import type { CalendarEvent } from './conflicts';
import { idsOf } from './series';

/** お知らせの状態。未確認 → 確認済み → 対応済み の順にだけ進む */
export type ConflictState = 'unreviewed' | 'acknowledged' | 'resolved';
/** 対応済みにした時に、何をしたか。ずらした / 準備した / 断った / そのまま迎えた */
export type Resolution = 'shifted' | 'prepared' | 'declined' | 'proceeded';
export type ConflictStatus = { state: ConflictState; resolution: Resolution | null };

export const UNREVIEWED: ConflictStatus = { state: 'unreviewed', resolution: null };

const NEXT: Record<ConflictState, ConflictState | null> = {
  unreviewed: 'acknowledged',
  acknowledged: 'resolved',
  resolved: null,
};

/** 次の状態へ進める。飛ばしたり戻したりはできない。何をしたかは対応済みにする時だけ付ける */
export function advanceStatus(current: ConflictStatus, to: ConflictState, resolution: Resolution | null = null): ConflictStatus {
  if (NEXT[current.state] !== to) throw new Error(`Cannot go from ${current.state} to ${to}`);
  if ((to === 'resolved') !== (resolution !== null)) throw new Error('A resolution is needed exactly when resolving');
  return { state: to, resolution };
}

/**
 * 保存されていないお知らせは未確認。状態は予定（ID）ごとに持つ。
 * お知らせの日は予測が動くとずれるので、鍵に入れない
 */
export const statusOf = (statuses: Map<string, ConflictStatus>, eventId: string): ConflictStatus => statuses.get(eventId) ?? UNREVIEWED;

/** お知らせの予定の状態。続く予定をまとめたものは、どの日のIDで残した状態でも引く */
export const statusOfEvent = (statuses: Map<string, ConflictStatus>, event: CalendarEvent): ConflictStatus =>
  statusOf(statuses, idsOf(event).find((id) => statuses.has(id)) ?? event.id);
