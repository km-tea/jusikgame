import { randomInt } from 'node:crypto';

export const RULE_STRENGTHS = ['weak', 'normal', 'strong'];
export const RULE_STRENGTH_LABELS = { weak: '약하게', normal: '보통', strong: '강하게' };

const BASE = {
  defense: { basis: 'holdings', perShare: 200 },
  unconditional: { rate: 0.10 },
  taste: { threshold: 4, riseRate: 0.20, fallRate: 0.10 },
  security: { activeRate: 0.13, inactiveDelta: -1000 },
  tech: { margin: 1, bonus: 1400, penalty: -700 },
  later: { min: 10, max: 30, bonus: 1500, penalty: -1000 },
  seed: { source: 'defense', bonus: 800, penalty: -500 },
  distribution: { margin: 1, bonus: 1100, penalty: -600 },
  media: { riseRate: 0.05, fallRate: -0.03 }
};

const VARIANTS = {
  defense: [
    { perShare: 150 }, { perShare: 250 }
  ],
  unconditional: [{ rate: 0.08 }, { rate: 0.12 }],
  taste: [{ threshold: 3, riseRate: 0.15, fallRate: 0.08 }, { threshold: 5, riseRate: 0.25, fallRate: 0.12 }],
  security: [{ activeRate: 0.10, inactiveDelta: -800 }, { activeRate: 0.16, inactiveDelta: -1200 }],
  tech: [{ margin: 2, bonus: 1100, penalty: -500 }, { margin: 1, bonus: 1700, penalty: -900 }],
  later: [{ min: 8, max: 25, bonus: 1200, penalty: -800 }, { min: 12, max: 28, bonus: 1800, penalty: -1200 }],
  seed: [{ bonus: 600, penalty: -400 }, { bonus: 1000, penalty: -700 }],
  distribution: [{ margin: 2, bonus: 900, penalty: -500 }, { margin: 1, bonus: 1400, penalty: -800 }],
  media: [{ riseRate: 0.04, fallRate: -0.02 }, { riseRate: 0.07, fallRate: -0.04 }]
};

const pick = list => list[randomInt(list.length)];
const shuffled = list => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

export function generateRuleConfig(strength = 'normal') {
  const level = RULE_STRENGTHS.includes(strength) ? strength : 'normal';
  const rules = structuredClone(BASE);
  if (level === 'weak') {
    // 약하게: 네 종목의 증감 수치만 조정. 판정 조건과 연동 구조는 유지한다.
    const numericOnly = [
      ['defense', { perShare: 150 }], ['defense', { perShare: 250 }],
      ['unconditional', { rate: 0.08 }], ['unconditional', { rate: 0.12 }],
      ['taste', { riseRate: 0.15, fallRate: 0.08 }], ['taste', { riseRate: 0.25, fallRate: 0.12 }],
      ['security', { activeRate: 0.10, inactiveDelta: -800 }], ['security', { activeRate: 0.16, inactiveDelta: -1200 }],
      ['tech', { bonus: 1100, penalty: -500 }], ['tech', { bonus: 1700, penalty: -900 }],
      ['later', { bonus: 1200, penalty: -800 }], ['later', { bonus: 1800, penalty: -1200 }],
      ['seed', { bonus: 600, penalty: -400 }], ['seed', { bonus: 1000, penalty: -700 }],
      ['distribution', { bonus: 900, penalty: -500 }], ['distribution', { bonus: 1400, penalty: -800 }],
      ['media', { riseRate: 0.04, fallRate: -0.02 }], ['media', { riseRate: 0.07, fallRate: -0.04 }]
    ];
    const selected = shuffled([...new Set(numericOnly.map(([key]) => key))]).slice(0, 4);
    for (const key of selected) Object.assign(rules[key], pick(numericOnly.filter(([candidate]) => candidate === key).map(([, value]) => value)));
  } else {
    // 보통: 여섯 종목을 바꾸며, 조건 변경과 수치 변경이 함께 나오도록 한다.
    const conditionKeys = shuffled(['taste', 'tech', 'later', 'distribution']).slice(0, 2);
    for (const key of conditionKeys) Object.assign(rules[key], pick(VARIANTS[key]));
    const numericKeys = shuffled(['defense', 'unconditional', 'security', 'seed', 'media', 'tech', 'later', 'distribution', 'taste'])
      .filter(key => !conditionKeys.includes(key)).slice(0, 4);
    for (const key of numericKeys) {
      const variant = pick(VARIANTS[key]);
      const numeric = Object.fromEntries(Object.entries(variant).filter(([field]) => !(
        (key === 'taste' && field === 'threshold') || (key === 'tech' && field === 'margin') ||
        (key === 'later' && ['min','max'].includes(field)) || (key === 'distribution' && field === 'margin')
      )));
      Object.assign(rules[key], numeric);
    }
  }
  if (level === 'strong') {
    // 강하게: 보통보다 두 종목을 더 변형하고, 연동 방식도 반드시 한 곳 바꾼다.
    const alreadyChanged = Object.keys(rules).filter(key => JSON.stringify(rules[key]) !== JSON.stringify(BASE[key]));
    const remaining = shuffled(Object.keys(VARIANTS).filter(key => !alreadyChanged.includes(key))).slice(0, 2);
    for (const key of remaining) Object.assign(rules[key], pick(VARIANTS[key]));
    if (randomInt(2) === 1) rules.defense.basis = 'buy_volume';
    else rules.seed.source = 'alt';
  }
  return { version: 1, strength: level, rules };
}

export function normalizeRuleConfig(config) {
  if (!config || config.version !== 1 || !config.rules) return { version: 1, strength: 'original', rules: structuredClone(BASE) };
  const rules = structuredClone(BASE);
  for (const key of Object.keys(BASE)) if (config.rules[key]) Object.assign(rules[key], config.rules[key]);
  return { version: 1, strength: RULE_STRENGTHS.includes(config.strength) ? config.strength : 'original', rules };
}

export function describeRuleConfig(input, stockCount = 10) {
  const { strength, rules } = normalizeRuleConfig(input);
  const signed = n => `${n > 0 ? '+' : ''}${n.toLocaleString('ko-KR')}`;
  const pct = n => `${Math.round(n * 100)}%`;
  return [
    { name:'맛소금융', group:'시장 흐름', rule:`현재 게임에 상장된 전체 ${stockCount}개 종목 중 맛소금융을 제외한 나머지 ${Math.max(0, stockCount - 1)}개 종목의 주가 방향을 확인합니다.`, detail:`${rules.taste.threshold}개 이상 상승하고 하락보다 많으면 ${pct(rules.taste.riseRate)}, ${rules.taste.threshold}개 이상 하락하고 상승보다 많으면 -${pct(rules.taste.fallRate)} 변동합니다. 같으면 변동 없습니다.`, note:stockCount===10?'새싹에너지·한결유통·별빛미디어도 시장 방향 집계에 포함합니다.':'기존 7종목 게임은 맛소금융을 제외한 6개 종목을 집계합니다.' },
    { name:'무조건설', group:'연동 종목', rule:'방어제철의 실제 적용 주가 방향을 확인합니다.', detail:`상승하면 +${pct(rules.unconditional.rate)}, 그렇지 않으면 -${pct(rules.unconditional.rate)}입니다.` },
    { name:'방어제철', group:'보유량·매수량 연동', rule:rules.defense.basis==='buy_volume'?'이번 라운드 방어제철의 순매수량(매수량-매도량)을 확인합니다.':'이번 라운드 종료 보유량과 직전 라운드 종료 보유량을 비교합니다.', detail:rules.defense.basis==='buy_volume'?`순매수 1주당 -${rules.defense.perShare}원, 순매도 1주당 +${rules.defense.perShare}원입니다.`:`보유량 1주 증가마다 -${rules.defense.perShare}원, 1주 감소마다 +${rules.defense.perShare}원입니다.` },
    { name:'알트엔터', group:'고정 변동', rule:'게임 생성 시 저장된 라운드별 변동 그래프를 따릅니다.', detail:'24라운드 기준 상승은 정확히 3회이며 전체 누적 흐름은 하락입니다. 15라운드는 앞 15개 변동값을 사용합니다.' },
    { name:'열림보안', group:'시크릿 연동', rule:'후자전자에 시크릿이 걸려 다음 라운드에 효과가 활성화되는지 확인합니다.', detail:`활성화되면 +${pct(rules.security.activeRate)}, 비활성화되면 ${signed(rules.security.inactiveDelta)}원입니다.` },
    { name:'코요테크', group:'매수량 연동', rule:`코요테크 매수량이 후자전자보다 ${rules.tech.margin}주 이상 많으면 상승 조건입니다.`, detail:`조건 충족 시 ${signed(rules.tech.bonus)}원, 그 외 ${signed(rules.tech.penalty)}원입니다.` },
    { name:'후자전자', group:'보유량 조건', rule:'이번 라운드 종료 시점의 전체 보유량을 확인합니다.', detail:`${rules.later.min}주 이상 ${rules.later.max}주 이하이면 ${signed(rules.later.bonus)}원, 그 외 ${signed(rules.later.penalty)}원입니다.` },
    { name:'새싹에너지', group:'연동 종목', rule:`${rules.seed.source==='alt'?'알트엔터':'방어제철'}의 실제 적용 주가 방향을 확인합니다.`, detail:`연동 종목이 상승하면 ${signed(rules.seed.bonus)}원, 그렇지 않으면 ${signed(rules.seed.penalty)}원입니다.` },
    { name:'한결유통', group:'매수량 연동', rule:`코요테크 매수량이 열림보안보다 ${rules.distribution.margin}주 이상 많으면 상승 조건입니다.`, detail:`조건 충족 시 ${signed(rules.distribution.bonus)}원, 그 외 ${signed(rules.distribution.penalty)}원입니다.` },
    { name:'별빛미디어', group:'연동 종목', rule:'알트엔터의 실제 적용 주가 방향을 확인합니다.', detail:`상승하면 +${pct(rules.media.riseRate)}, 그렇지 않으면 ${pct(rules.media.fallRate)}입니다.` }
  ].map(item => ({ ...item, strength }));
}
