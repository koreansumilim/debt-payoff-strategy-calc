/* ==========================================================================
   빚 탈출 수첩 — 대출 상환 전략 보조기 (debt-payoff-strategy-calc)
   --------------------------------------------------------------------------
   이 파일만 수정하면 사이트에 바로 반영됩니다. (빌드 과정 없음)

   1) siteUrl — 배포 주소 (canonical · og:url · og:image)
   2) analytics.goatcounter — 방문 통계 슬롯 (GoatCounter, 쿠키리스·비공개 대시보드)
      · 2026-12-26 대표님 승인("게시")으로 enabled:true · siteCode:'koreansumilim'
   3) paidGuide — 유료 가이드/전자책 슬롯
      · 미확정 상품(크몽·리틀리 등) 가격·링크 하드코딩 금지 → 기본 꺼짐
   4) coupangMidBanner — 입력 카드 아래 '에디터 추천 팁' 카드 슬롯 (기본 꺼짐)
   5) coupangBanner — 페이지 하단 배너 슬롯 (기본 꺼짐)
   6) related.interestCutter — 기존 「이자줄임표」(단일 대출 계산기) 상호 링크
   ========================================================================== */

window.DEBT_PAYOFF_CONFIG = {
  siteName: '빚 탈출 수첩 — 대출 상환 전략 보조기',
  publisherName: '빚 탈출 수첩',
  updated: '2026-12-26',

  /* 배포 주소 */
  siteUrl: 'https://koreansumilim.github.io/debt-payoff-strategy-calc/',

  /* 방문 통계 슬롯 — 2026-12-26 대표님 승인("게시")으로 활성화 (GoatCounter, 쿠키리스·비공개) */
  analytics: {
    goatcounter: {
      enabled: true,
      siteCode: 'koreansumilim'
    }
  },

  /* 유료 가이드 슬롯 — 미확정 상품은 enabled:false, url:'' 로만 둡니다 */
  paidGuide: {
    enabled: false,
    badge: '',
    title: '',
    description: '',
    bullets: [],
    priceLabel: '',
    priceNote: '',
    ctaLabel: '',
    url: '',
    note: '',
    rel: 'noopener'
  },

  /* 쿠팡 파트너스 중간 추천 카드 — 2026-12-29 1팀 단축 링크 연결 완료(?subid=webtool)
     · 인디고 생활의 온도 만년형 가계부, 올리브 (productId 1198912576 · 11,390원 · 상품평 1,927 · ★4.5) */
  coupangMidBanner: {
    enabled: true,
    kicker: '💡 빚 갚으며 같이 쓰는 것',
    title: '갚는 돈과 남는 돈, 한 권에 적으면 다음 달이 보여요',
    description: '인디고 생활의 온도 만년형 가계부 (올리브) — 11,390원 · 상품평 1,927 · ★4.5. 매달 들어오고 나가는 돈을 손으로 적으며 갚을 돈을 함께 확인해 보세요.',
    ctaLabel: '가계부 살펴보기',
    url: 'https://link.coupang.com/a/jRMkMfitCC?subid=webtool',
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.'
  },

  /* 쿠팡 파트너스 하단 배너 — 2026-12-29 연결
     · 지폐 100장 수납 저축챌린지 지폐보관함, 검정 (productId 9551861359 · 5,000원 · 상품평 53) */
  coupangBanner: {
    enabled: true,
    badge: '쿠팡 파트너스',
    title: '현금 상환·비상금은 한곳에 모아 두면 덜 쓰게 돼요',
    description: '지폐 100장 수납가능 저축챌린지 지폐보관함 (검정) — 5,000원 · 상품평 53. 100장 단위로 꽂아 두는 절약 노트로 비상금·저축 목표를 눈으로 보며 모아 보세요.',
    imageUrl: '',
    ctaLabel: '저축 보관함 보기',
    url: 'https://link.coupang.com/a/jRMmrJs3We?subid=webtool',
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.'
  },

  /* 상호 링크 (단일 대출 정밀 계산은 기존 「이자줄임표」로) */
  related: {
    interestCutter: 'https://koreansumilim.github.io/loan-repayment-calc/',
    interestCutterName: '이자줄임표 — 대출 상환 계산기'
  }
};
