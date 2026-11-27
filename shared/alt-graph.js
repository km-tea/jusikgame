// 알트엔터의 실제 라운드별 변동값. 로고 그래프와 서버 주가 엔진이 함께 사용합니다.
export const ALT_DELTAS = Object.freeze([
  -500, -300, 700, -600, -400, -500, -300, 800,
  -600, -400, -500, -300, 900, -600, -500, -400,
  -300, -500, -400, -300, -500, -400, -300, -500
]);

// 시작 주가를 기준으로 누적한 추세를 로고의 SVG 좌표(0~100)에 맞춥니다.
export function getAltLogoPoints(deltas = ALT_DELTAS) {
  const cumulative = [0];
  for (const delta of deltas) cumulative.push(cumulative[cumulative.length - 1] + delta);
  const min = Math.min(...cumulative);
  const max = Math.max(...cumulative);
  const span = Math.max(1, max - min);
  return cumulative.map((value, index) => ({
    x: 5 + (index / (cumulative.length - 1)) * 90,
    y: 8 + ((max - value) / span) * 80,
    rising: index > 0 && deltas[index - 1] > 0
  }));
}

export function validateAltDeltas(deltas = ALT_DELTAS) {
  return Array.isArray(deltas)
    && deltas.length === 24
    && deltas.filter(value => value > 0).length === 3
    && deltas.reduce((sum, value) => sum + value, 0) < 0
    && deltas.slice(0, 15).filter(value => value > 0).length === 3;
}
