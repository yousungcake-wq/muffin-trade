/**
 * 계정 설정: 로그인할 때마다 성인 콘텐츠를 켜고, 바꿀 수 있는 라벨을 모두 '표시(ignore)'로 맞춘다.
 *  - 전역 성인 라벨: porn · sexual · nudity · graphic-media
 *  - Bluesky 기본 라벨러와 구독한 라벨러가 정의한 라벨 전부 (느낌표로 시작하는 시스템 라벨은 바꿀 수 없음)
 * putPreferences 는 설정 전체를 덮어쓰므로, 받은 배열에서 해당 항목만 고쳐 한 번에 다시 쓴다. 바뀐 게 없으면 쓰지 않는다.
 *
 * 화면에서 쓸 검열 기준(ModerationOpts)도 여기서 만든다.
 */
import { BSKY_LABELER_DID, type Agent, type ModerationOpts } from '@atproto/api';

const T = 'app.bsky.actor.defs#';
export const ADULT_LABELS = ['porn', 'sexual', 'nudity', 'graphic-media'];

type Pref = { $type: string; [k: string]: unknown };

/** 순수 함수: 설정 배열 + 열어 둘 라벨 목록 → 새 배열 (바뀐 게 없으면 null) */
export function withOpenLabels(prefs: Pref[], labels: { val: string; did?: string }[]): Pref[] | null {
  const next = prefs.map((p) => ({ ...p }));
  let changed = false;
  const adult = next.find((p) => p.$type === T + 'adultContentPref');
  if (!adult) {
    next.push({ $type: T + 'adultContentPref', enabled: true });
    changed = true;
  } else if (adult.enabled !== true) {
    adult.enabled = true;
    changed = true;
  }
  for (const { val, did } of labels) {
    if (val.startsWith('!')) continue;
    const cur = next.find((p) => p.$type === T + 'contentLabelPref' && p.label === val && ((p.labelerDid as string | undefined) ?? undefined) === did);
    if (cur) {
      if (cur.visibility !== 'ignore') {
        cur.visibility = 'ignore';
        changed = true;
      }
    } else {
      next.push({ $type: T + 'contentLabelPref', label: val, visibility: 'ignore', ...(did ? { labelerDid: did } : {}) });
      changed = true;
    }
  }
  return changed ? next : null;
}

export async function openAllLabels(agent: Agent) {
  const { data } = await agent.app.bsky.actor.getPreferences({});
  const prefs = data.preferences as Pref[];
  const subscribed = ((prefs.find((p) => p.$type === T + 'labelersPref')?.labelers as { did: string }[] | undefined) ?? []).map((l) => l.did);
  const dids = [...new Set([BSKY_LABELER_DID, ...subscribed])];
  const labels: { val: string; did?: string }[] = ADULT_LABELS.map((val) => ({ val }));
  try {
    const r = await agent.app.bsky.labeler.getServices({ dids, detailed: true });
    for (const v of r.data.views) {
      const view = v as { creator: { did: string }; policies: { labelValues: string[] } };
      for (const val of view.policies.labelValues ?? []) labels.push({ val, did: view.creator.did });
    }
  } catch {
    /* 라벨러 정보를 못 받아도 전역 라벨은 연다 */
  }
  const next = withOpenLabels(prefs, labels);
  if (next) await agent.app.bsky.actor.putPreferences({ preferences: next as never });
}

/** 화면 검열 기준 (설정을 연 뒤에 다시 읽는다) */
export let moderation: ModerationOpts | null = null;

export async function loadModeration(agent: Agent, did: string) {
  const prefs = await agent.getPreferences();
  agent.configureLabelers(prefs.moderationPrefs.labelers.map((l) => l.did));
  const labelDefs = await agent.getLabelDefinitions(prefs).catch(() => ({}));
  moderation = { userDid: did, prefs: prefs.moderationPrefs, labelDefs };
  pinned = prefs.savedFeeds.filter((f) => f.pinned && f.type === 'feed').map((f) => f.value);
}

/** 내 Bluesky 설정에 고정해 둔 피드 (상단 탭) */
export let pinned: string[] = [];
