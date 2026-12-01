export type DiagnosticStage = 'abrindo' | 'editando' | 'exportando' | 'pronto';

export interface InterruptedSessionInfo {
  interrupted: boolean;
  stage?: string;
  label?: string;
}

export interface DiagnosticEntry {
  ts: number;
  tag: string;
  message: string;
}

interface StageRecord {
  stage: DiagnosticStage;
  label?: string;
  ts: number;
  dismissed?: boolean;
}

const STAGE_KEY = 'openpics_ios_stage_v1';
const STAGE_HISTORY_KEY = 'openpics_ios_stage_hist_v1';
const DIAG_KEY = 'openpics_ios_diag_v1';
const MAX_DIAG_ENTRIES = 20;
const MAX_STAGE_HISTORY = 12;
const INTERRUPTED_TTL_MS = 24 * 60 * 60 * 1000;

let bootSnapshotLoaded = false;
let bootStageSnapshot: StageRecord | null = null;
let bootDismissed = false;

let diagLoaded = false;
let diagBuffer: DiagnosticEntry[] = [];

let stageHistLoaded = false;
let stageHistBuffer: StageRecord[] = [];

function safeGetItem(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function sanitizeText(value: string | undefined, maxLen: number): string {
  if (!value) return '';
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function isValidStage(value: unknown): value is DiagnosticStage {
  return value === 'abrindo' || value === 'editando' || value === 'exportando' || value === 'pronto';
}

function parseStageRecord(raw: string | null): StageRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StageRecord>;
    if (!parsed || !isValidStage(parsed.stage) || typeof parsed.ts !== 'number') return null;
    return {
      stage: parsed.stage,
      label: typeof parsed.label === 'string' ? sanitizeText(parsed.label, 80) : undefined,
      ts: parsed.ts,
      dismissed: Boolean(parsed.dismissed),
    };
  } catch {
    return null;
  }
}

function ensureBootSnapshotLoaded(): void {
  if (bootSnapshotLoaded) return;
  bootSnapshotLoaded = true;
  bootStageSnapshot = parseStageRecord(safeGetItem(STAGE_KEY));
  bootDismissed = Boolean(bootStageSnapshot?.dismissed);
}

function ensureDiagLoaded(): void {
  if (diagLoaded) return;
  diagLoaded = true;
  const raw = safeGetItem(DIAG_KEY);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    diagBuffer = parsed
      .filter(
        (e): e is DiagnosticEntry =>
          Boolean(e) &&
          typeof e.ts === 'number' &&
          typeof e.tag === 'string' &&
          typeof e.message === 'string'
      )
      .slice(-MAX_DIAG_ENTRIES);
  } catch {
    diagBuffer = [];
  }
}

function ensureStageHistoryLoaded(): void {
  if (stageHistLoaded) return;
  stageHistLoaded = true;
  const raw = safeGetItem(STAGE_HISTORY_KEY);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    stageHistBuffer = parsed
      .filter(
        (e): e is StageRecord =>
          Boolean(e) && isValidStage(e.stage) && typeof e.ts === 'number'
      )
      .slice(-MAX_STAGE_HISTORY);
  } catch {
    stageHistBuffer = [];
  }
}

/**
 * Returns true when running on iOS / iPadOS (including iPadOS Safari desktop-mode UA).
 */
export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  if ((navigator.platform === 'MacIntel' || /Macintosh/i.test(ua)) && (navigator.maxTouchPoints ?? 0) > 1) {
    return true;
  }
  return false;
}

/**
 * Parses the iOS / iPadOS major and minor version from the User-Agent string.
 * Returns null on non-iOS platforms or when the version cannot be determined.
 */
export function getIOSVersion(): [number, number] | null {
  if (!isIOSDevice() || typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent || '';

  const mobileMatch = ua.match(/(?:iPhone\s+OS|CPU\s+(?:iPhone\s+)?OS|iPad;\s+CPU\s+OS)\s+(\d+)_(\d+)/i);
  if (mobileMatch) {
    return [Number(mobileMatch[1]), Number(mobileMatch[2])];
  }

  if (/Macintosh/i.test(ua)) {
    const safariMatch = ua.match(/Version\/(\d+)\.(\d+)/i);
    if (safariMatch) {
      return [Number(safariMatch[1]), Number(safariMatch[2])];
    }
  }

  const genericMatch = ua.match(/OS\s+(\d+)_(\d+)\s+like\s+Mac\s+OS\s+X/i);
  if (genericMatch) {
    return [Number(genericMatch[1]), Number(genericMatch[2])];
  }

  return null;
}

/**
 * Returns true when running on iOS strictly older than 16.4 (Tailwind v4 minimum target).
 */
export function isBelowIOS164(): boolean {
  const version = getIOSVersion();
  if (!version) return false;
  return version[0] < 16 || (version[0] === 16 && version[1] < 4);
}

/**
 * Returns a safe maximum 2D/GPU pixel area for the current platform.
 * iOS Safari enforces a ~16.77 MP (4096x4096) 2D canvas cap and tight Jetsam RAM limits.
 */
export function getSafeCanvasMaxArea(): number {
  if (isIOSDevice()) return 16_000_000;
  // Android phones/tablets share RAM with the GPU and Chrome kills or stalls the tab well
  // before desktop limits; 24 MP keeps decode + canvas + encode under ~300 MB.
  if (isMobileDevice()) return 24_000_000;
  return 64_000_000;
}

/**
 * Returns true on phones/tablets (iOS, iPadOS, Android or any touch-first device), where
 * export must use the conservative memory path.
 */
export function isMobileDevice(): boolean {
  if (isIOSDevice()) return true;
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|Mobile|Silk|Kindle/i.test(ua)) return true;
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  return Boolean(uaData?.mobile);
}

/**
 * Marks the current execution stage in localStorage so an abrupt OS kill (Jetsam)
 * can be detected on the next boot.
 */
export function beginStage(stage: DiagnosticStage, label?: string): void {
  ensureBootSnapshotLoaded();
  ensureStageHistoryLoaded();

  const cleanLabel = label ? sanitizeText(label, 80) : undefined;
  const record: StageRecord = {
    stage,
    ...(cleanLabel ? { label: cleanLabel } : {}),
    ts: Date.now(),
    dismissed: false,
  };
  safeSetItem(STAGE_KEY, JSON.stringify(record));

  stageHistBuffer = [...stageHistBuffer, record].slice(-MAX_STAGE_HISTORY);
  safeSetItem(STAGE_HISTORY_KEY, JSON.stringify(stageHistBuffer));
}

/**
 * Marks the current stage as safely finished ('pronto').
 */
export function markStageDone(): void {
  beginStage('pronto');
}

/**
 * Checks whether the previous session terminated unexpectedly during 'abrindo' or 'exportando'
 * within the last 24 hours and has not yet been dismissed.
 */
export function getInterruptedSession(): InterruptedSessionInfo {
  ensureBootSnapshotLoaded();
  if (bootDismissed || !bootStageSnapshot) {
    return { interrupted: false };
  }
  const { stage, label, ts, dismissed } = bootStageSnapshot;
  if (dismissed || (stage !== 'abrindo' && stage !== 'exportando')) {
    return { interrupted: false };
  }
  const age = Date.now() - ts;
  if (age < 0 || age > INTERRUPTED_TTL_MS) {
    return { interrupted: false };
  }
  return {
    interrupted: true,
    stage,
    ...(label ? { label } : {}),
  };
}

/**
 * Dismisses the interrupted-session notice so it won't reappear on subsequent checks.
 */
export function dismissInterruptedSession(): void {
  ensureBootSnapshotLoaded();
  bootDismissed = true;
  if (bootStageSnapshot) {
    bootStageSnapshot = { ...bootStageSnapshot, dismissed: true };
  }
  const current = parseStageRecord(safeGetItem(STAGE_KEY));
  if (current && (current.stage === 'abrindo' || current.stage === 'exportando')) {
    safeSetItem(STAGE_KEY, JSON.stringify({ ...current, dismissed: true }));
  }
}

/**
 * Appends a lightweight diagnostic event (tag + message) to the 20-entry ring buffer.
 * Never store pixel buffers or personal filenames here.
 */
export function pushDiagnostic(tag: string, message: string): void {
  ensureDiagLoaded();
  const entry: DiagnosticEntry = {
    ts: Date.now(),
    tag: sanitizeText(tag, 40) || 'info',
    message: sanitizeText(message, 240) || '(sem detalhes)',
  };
  diagBuffer = [...diagBuffer, entry].slice(-MAX_DIAG_ENTRIES);
  safeSetItem(DIAG_KEY, JSON.stringify(diagBuffer));
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toISOString();
  } catch {
    return String(ts);
  }
}

/**
 * Builds a plain-text pt-BR diagnostic report suitable for copying to clipboard / sharing.
 */
export function formatDiagnosticReport(extra?: {
  maxTextureSize?: number;
  rendererName?: string;
}): string {
  ensureBootSnapshotLoaded();
  ensureStageHistoryLoaded();
  ensureDiagLoaded();

  const ios = isIOSDevice();
  const ver = getIOSVersion();
  const verText = ver ? `${ver[0]}.${ver[1]}` : 'N/A';

  const screenText =
    typeof window !== 'undefined' && typeof screen !== 'undefined'
      ? `${screen.width}×${screen.height} · DPR ${window.devicePixelRatio || 1}`
      : 'indisponível';

  const navWithMem =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number })
      : undefined;
  const memText =
    typeof navWithMem?.deviceMemory === 'number'
      ? `${navWithMem.deviceMemory} GB`
      : 'não informada pelo navegador';

  const texText =
    typeof extra?.maxTextureSize === 'number' ? `${extra.maxTextureSize} px` : 'não informado';
  const rendererText = extra?.rendererName ? sanitizeText(extra.rendererName, 120) : 'não informado';

  const interrupted = getInterruptedSession();
  const interruptedText = interrupted.interrupted
    ? `Sim (etapa "${interrupted.stage}"${interrupted.label ? ` · ${interrupted.label}` : ''})`
    : 'Não';

  const lines: string[] = [
    'OpenPics Studio — Relatório de Diagnóstico',
    `Gerado em: ${formatTime(Date.now())}`,
    `Dispositivo iOS: ${ios ? 'Sim' : 'Não'}`,
    `Versão iOS: ${verText}`,
    `Tela: ${screenText}`,
    `Memória do aparelho: ${memText}`,
    `Limite seguro de saída: ${(getSafeCanvasMaxArea() / 1_000_000).toFixed(0)} MP`,
    `WebGL2: textura máx. ${texText} · renderizador: ${rendererText}`,
    `Sessão interrompida pendente: ${interruptedText}`,
    '',
    `Histórico de etapas (${stageHistBuffer.length}):`,
  ];

  if (stageHistBuffer.length === 0) {
    lines.push('  (nenhuma etapa registrada)');
  } else {
    for (const s of stageHistBuffer) {
      lines.push(`  [${formatTime(s.ts)}] ${s.stage}${s.label ? ` (${s.label})` : ''}`);
    }
  }

  lines.push('');
  lines.push(`Eventos de diagnóstico (${diagBuffer.length}):`);
  if (diagBuffer.length === 0) {
    lines.push('  (nenhum evento registrado)');
  } else {
    for (const d of diagBuffer) {
      lines.push(`  [${formatTime(d.ts)}] [${d.tag}] ${d.message}`);
    }
  }

  return lines.join('\n');
}
