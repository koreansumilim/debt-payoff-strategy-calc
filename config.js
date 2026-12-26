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

  /* 쿠팡 파트너스 중간 추천 카드 (기본 꺼짐 · 1팀 단축 링크 수령 후 반영) */
  coupangMidBanner: {
    enabled: false,
    kicker: '',
    title: '',
    description: '',
    ctaLabel: '살펴보기',
    url: '',
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.'
  },

  /* 쿠팡 파트너스 하단 배너 (기본 꺼짐) */
  coupangBanner: {
    enabled: false,
    badge: '쿠팡 파트너스',
    title: '',
    description: '',
    imageUrl: '',
    ctaLabel: '쿠팡에서 보기',
    url: '',
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.'
  },

  /* 상호 링크 (단일 대출 정밀 계산은 기존 「이자줄임표」로) */
  related: {
    interestCutter: 'https://koreansumilim.github.io/loan-repayment-calc/',
    interestCutterName: '이자줄임표 — 대출 상환 계산기'
  }
};
