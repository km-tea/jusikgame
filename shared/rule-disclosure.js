import { normalizeRuleConfig } from './rule-variants.js';

export const disclosureRound = (rawRound, total) => total === 24 ? rawRound : Math.max(1, Math.round(rawRound * 0.6));

export const rulesFor = (round, total, config = null, stockCount = 10) => {
 const { rules } = normalizeRuleConfig(config);
 const p = n => `${Math.round(n*100)}%`;
 const signed = n => `${n>0?'+':''}${n.toLocaleString('ko-KR')}`;
 const items = {
  '맛소금융': [[20,`나머지 ${Math.max(0,stockCount-1)}개 종목 중`],[20,`${rules.taste.threshold}개 이상의`],[5,'주식이'],[15,'상승하고 하락보다 많을'],[5,'경우'],[0,`다음 라운드 +${p(rules.taste.riseRate)},`],[20,`${rules.taste.threshold}개 이상의`],[5,'주식이'],[15,'하락하고 상승보다 많을 경우'],[0,'다음'],[10,`라운드 -${p(rules.taste.fallRate)}`]],
  '무조건설': [[20,'방어제철의'],[0,'가격이'],[10,`올랐으면 +${p(rules.unconditional.rate)},`],[5,'그렇지 않으면'],[15,`-${p(rules.unconditional.rate)}`]],
  '방어제철': rules.defense.basis==='buy_volume'
    ? [[20,'방어제철의'],[5,'순매수량이'],[15,'증가한 만큼'],[10,`1주당 -${rules.defense.perShare}원`],[15,'순매도한 만큼'],[10,`1주당 +${rules.defense.perShare}원`]]
    : [[20,'방어제철의'],[5,'보유 총량이'],[15,'증가한 만큼'],[10,`1주당 -${rules.defense.perShare}원`],[15,'감소한 만큼'],[10,`1주당 +${rules.defense.perShare}원`]],
  '알트엔터': [[5,'알트엔터의'],[10,'주가 변동'],[15,'그래프는'],[20,'미스터리 거래소 로고'],[15,'와 일치'],[0,'한다']],
  '열림보안': [[15,'후자전자에'],[20,'시크릿이 걸려'],[0,'있으면'],[5,`+${p(rules.security.activeRate)},`],[0,'그렇지'],[5,'않으면'],[10,`${signed(rules.security.inactiveDelta)}원`]],
  '코요테크': [[5,'코요테크의'],[15,'매수량이'],[20,'후자전자의'],[0,'매수량'],[15,'보다'],[0,`${rules.tech.margin}주 이상 많을 경우`],[10,`${signed(rules.tech.bonus)}원,`],[5,'그렇지 않으면'],[10,`${signed(rules.tech.penalty)}원`]],
  '후자전자': [[10,'후자전자의'],[15,'보유 총량이'],[20,`${rules.later.min}주`],[5,'이상'],[20,`${rules.later.max}주`],[5,`이하이면 ${signed(rules.later.bonus)}원,`],[5,'그렇지 않으면'],[15,`${signed(rules.later.penalty)}원`]],
  '새싹에너지': [[15,`${rules.seed.source==='alt'?'알트엔터':'방어제철'}의`],[0,'주가가'],[5,'상승하면'],[10,`${signed(rules.seed.bonus)}원,`],[5,'그렇지 않으면'],[10,`${signed(rules.seed.penalty)}원`]],
  '한결유통': [[15,'코요테크의 매수량이'],[10,'열림보안의 매수량보다'],[0,`${rules.distribution.margin}주 이상`],[5,`많으면 ${signed(rules.distribution.bonus)}원,`],[0,'그렇지 않으면'],[5,`${signed(rules.distribution.penalty)}원`]],
  '별빛미디어': [[15,'알트엔터의'],[0,'주가가'],[5,'상승하면'],[10,`+${p(rules.media.riseRate)},`],[0,'그렇지 않으면'],[10,p(rules.media.fallRate)]]
 };
 const revealRound=rawAt=>disclosureRound(rawAt,total);
 const stage=total===24?[5,10,15,20]:[3,6,9,12];
 const render=parts=>parts.map(([rawAt,word])=>{
  if(rawAt===0 || revealRound(rawAt)<=round)return word;
  const dots='●'.repeat(Math.max(2,[...word.replace(/\s/g,'')].length));
  return revealRound(rawAt)===stage.find(n=>n>round)?`[[NEXT:${dots}]]`:dots;
 }).join(' ');
 return Object.entries(items).map(([stock_name,parts])=>{
  // 모든 종목은 게임 시작부터 최소 한 가지 단서를 보여 준다.
  const visibleParts=parts.map(([rawAt,word],index)=>index===0?[0,word]:[rawAt,word]);
  const nextStage=stage.find(n=>n>round && visibleParts.some(([rawAt])=>rawAt!==0 && revealRound(rawAt)===n));
  const nextWords=nextStage?visibleParts.filter(([rawAt])=>rawAt!==0 && revealRound(rawAt)===nextStage).map(([,word])=>word):[];
  return {stock_name,display:render(visibleParts),next_clue:nextWords.join(' '),next_clue_round:nextWords.length?nextStage:null};
 });
};
