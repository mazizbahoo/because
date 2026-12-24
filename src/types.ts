export type Confidence = 'confirmed' | 'likely';

export interface Frame {
  fn: string;
  file: string;
  line: number;
  col: number;
  /** True for code the developer did not write, such as a framework. */
  library: boolean;
}

export type Trigger =
  | { kind: 'event'; type: string; label: string }
  | { kind: 'load' }
  | { kind: 'timer'; label: string }
  | { kind: 'unknown' };

export interface RequestRecord {
  id: number;
  method: string;
  url: string;
  status?: number;
  /** Milliseconds since navigation, from `performance.now()`. */
  at: number;
  trigger: Trigger;
  /** The request whose response led to this one. */
  parent?: number;
  frames: Frame[];
}

export type Source =
  | { kind: 'response'; request: number; path: string; raw: unknown; transform?: string }
  /** `path`, `raw` and `from` are present when the text matches data embedded in the page, such as `__NEXT_DATA__`. */
  | { kind: 'html'; path?: string; raw?: unknown; transform?: string; from?: string }
  | { kind: 'code'; frame: Frame }
  | { kind: 'input'; label: string }
  | { kind: 'storage'; area: 'local' | 'session'; key: string };

export interface Explanation {
  text: string;
  selector: string;
  verdict: 'traced' | 'partial' | 'unknown';
  write?: { frame?: Frame; component?: string; confidence: Confidence };
  source?: { value: Source; confidence: Confidence };
  /** Filled instead of guessing when several sources match equally well. */
  alternatives: Source[];
  /** Nearest first, back to the trigger. */
  requests: RequestRecord[];
  trigger: Trigger;
  notes: string[];
}
