/*!
 * 빚 탈출 수첩 — 대출 상환 전략 보조기 (debt-payoff-strategy-calc)
 * ---------------------------------------------------------------------------
 * 외부 라이브러리·CDN·서버 없음. 모든 계산과 저장은 브라우저 안에서만 이루어집니다.
 *   · 탭 1: 눈사태 vs 눈덩이 비교 · 중도상환수수료 손익분기 · 월 추가 상환 시뮬레이터
 *   · 탭 2: 오늘의 응원 한 줄 · 탈출 게이지 & 마일스톤 · 오늘 아낀 돈 보태기
 *   · 저장: localStorage["debtPayoffStrategy.v1.state"] + JSON 백업/복원
 *
 * 계산 기준
 *   · 월 이자 = 잔액 × (연이자율 ÷ 12 ÷ 100) — 매월 복리
 *   · 매달 모든 대출에 '월 최소 상환액'을 내고, 남는 금액(추가 상환 + 완납된 대출의 최소 상환액)을
 *     전략 순서(눈사태: 연이자율 높은 순 / 눈덩이: 잔액 적은 순)대로 1순위 대출에 몰아서 상환
 *   · 최대 600개월(50년) 상한, 잔액이 줄지 않으면 '완납 불가'로 판정(무한루프 방지)
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'debtPayoffStrategy.v1.state';
  var MAX_MONTHS = 600;
  var DISCLAIMER = '본 계산 결과는 참고용 모의 계산이며 실제 금융기관의 상환 조건·우대금리·수수료 산정 방식과 다를 수 있습니다. 투자 또는 대출 자문이 아닙니다.';

  var MILESTONES = [
    { key: 'm1', pct: 1, label: '첫걸음', icon: '🌱' },
    { key: 'm10', pct: 10, label: '10% 돌파', icon: '🌿' },
    { key: 'm25', pct: 25, label: '25% 돌파', icon: '🍀' },
    { key: 'm50', pct: 50, label: '절반 달성', icon: '🌤' },
    { key: 'm75', pct: 75, label: '75% 돌파', icon: '🏔' },
    { key: 'm100', pct: 100, label: '완납!', icon: '🎉' }
  ];

  var QUOTES = [
    '오늘 갚은 만큼, 내일의 숨이 조금 더 편해집니다.',
    '빚은 한 번에 사라지지 않아도, 줄어드는 건 분명해요.',
    '이자를 아끼는 가장 빠른 방법은, 지금 한 번 더 확인하는 것.',
    '1%도 0%가 아니에요. 첫걸음이 제일 어렵고, 제일 중요합니다.',
    '숫자를 적어 본 사람만이 어디로 가야 할지 알 수 있어요.',
    '작은 금액이라도 미리 갚으면, 그만큼 이자가 못 자랍니다.',
    '남은 잔액이 줄었으면, 오늘 하루는 잘 버틴 겁니다.',
    '급하지 않게, 하지만 멈추지 않게.',
    '빚의 반대편에는 늘 ‘선택할 수 있는 하루’가 있어요.',
    '커피 한 잔 값이면 충분해요. 오늘 아낀 돈을 한 줄 적어 보세요.',
    '고금리부터 갚는 건 욕심이 아니라 순서를 아는 일이에요.',
    '완납은 어느 날 갑자기 오지 않고, 매달의 작은 선택이 모여 도착해요.',
    '당신의 소득이 아니라, 당신의 꾸준함이 상환을 끝냅니다.',
    '돈 걱정이 많은 날은, 숫자만 딱 하나 확인하고 덮어 두세요.',
    '잘하고 있어요. 이 문장을 읽고 있다는 것부터가 한 걸음입니다.',
    '갚는 동안에도 삶은 계속돼요. 너무 조이지 말고, 꾸준히.',
    '한 달을 줄이면, 그 한 달은 온전히 당신의 것입니다.',
    '불안할 때일수록 계산기 앞에 앉았을 때 마음이 차분해집니다.',
    '지금 가진 계획 하나가, 막연한 걱정 열 개보다 낫습니다.',
    '카드론·리볼빙은 이자가 빨라요. 가장 먼저 손대면 효과가 큽니다.',
    '누구의 속도와 비교하지 않아도 됩니다. 당신의 달력만 보세요.',
    '오늘 5,000원을 보태는 손이, 내일의 5만 원을 지켜 줍니다.',
    '상환표가 길어 보여도, 당신이 할 일은 이번 달 것 하나뿐이에요.',
    '빚을 갚는 건 벌을 받는 게 아니에요. 미래의 나에게 주는 선물입니다.',
    '중도상환수수료가 아까우면, 계산해 보세요. 대부분의 답은 계산에 있어요.',
    '돈 때문에 잃는 잠은 아깝습니다. 오늘은 여기까지 확인하고 푹 쉬세요.',
    '10만 원 남았다고 실망하지 마세요. 90만 원은 이미 갚은 겁니다.',
    '어제보다 잔액이 적다면, 그게 이번 주의 승리예요.',
    '혼자 감당하지 않아도 돼요. 숫자를 적어 두면, 함께 볼 수 있으니까요.',
    '끝을 보는 사람은 오늘 한 칸만 생각합니다.'
  ];

  var LOAN_COLORS = ['#63997A', '#EDBB45', '#E3835F', '#8F82C8', '#5F9BC2', '#DB8BAE', '#6FB2A2', '#C99A6A'];

  /* ========================================================================
     1. 공통 유틸
     ======================================================================== */

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function toNumber(v) {
    if (isNum(v)) return v;
    var s = String(v == null ? '' : v).replace(/,/g, '').replace(/[^\d.\-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function fmtWon(n) {
    var v = Math.round(isNum(n) ? n : toNumber(n));
    var neg = v < 0;
    var s = Math.abs(v).toLocaleString('ko-KR');
    return (neg ? '-' : '') + s + '원';
  }

  /** 금액을 짧게: 1억 2,000만 / 2,550만 / 9,000원 */
  function fmtShort(n) {
    var v = Math.abs(isNum(n) ? n : toNumber(n));
    var sign = n < 0 ? '-' : '';
    if (v >= 100000000) {
      var eok = Math.floor(v / 100000000);
      var man = Math.round((v % 100000000) / 10000);
      return sign + eok.toLocaleString('ko-KR') + '억' + (man > 0 ? ' ' + man.toLocaleString('ko-KR') + '만' : '');
    }
    if (v >= 10000) return sign + Math.round(v / 10000).toLocaleString('ko-KR') + '만';
    return sign + Math.round(v).toLocaleString('ko-KR') + '원';
  }

  function fmtNum(n) { return (isNum(n) ? n : toNumber(n)).toLocaleString('ko-KR'); }

  function uid() {
    return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /** 오늘부터 n개월 뒤 → "2029년 3월" */
  function completionLabel(months, from) {
    var m = Math.round(toNumber(months));
    if (m <= 0) return '-';
    var d = from ? new Date(from.getTime()) : new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + m);
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월';
  }

  /* ========================================================================
     2. 계산 엔진 (순수 함수)
     ======================================================================== */

  /**
   * 대출 객체 정리. 금액은 원 단위, 이자율·수수료율은 % 단위.
   */
  function normalizeLoan(raw) {
    raw = raw || {};
    return {
      id: raw.id ? String(raw.id) : uid(),
      name: String(raw.name == null ? '' : raw.name).slice(0, 40) || '이름 없는 대출',
      balance: Math.max(0, toNumber(raw.balance)),
      rate: clamp(toNumber(raw.rate), 0, 100),
      minPayment: Math.max(0, toNumber(raw.minPayment)),
      feeRate: clamp(toNumber(raw.feeRate), 0, 100),
      feeMonths: clamp(Math.round(toNumber(raw.feeMonths)), 0, MAX_MONTHS)
    };
  }

  /** 전략별 상환 우선순위 정렬 (원본 배열은 건드리지 않음) */
  function sortLoans(loans, strategy) {
    var arr = (loans || []).slice();
    if (strategy === 'snowball') {
      arr.sort(function (a, b) {
        return (a.balance - b.balance) || (b.rate - a.rate) || String(a.id).localeCompare(String(b.id));
      });
    } else {
      arr.sort(function (a, b) {
        return (b.rate - a.rate) || (a.balance - b.balance) || String(a.id).localeCompare(String(b.id));
      });
    }
    return arr;
  }

  /**
   * 여러 대출 상환 시뮬레이션
   * @param {Array} loans 대출 목록
   * @param {'avalanche'|'snowball'} strategy
   * @param {number} extraMonthly 매달 추가 상환액
   * @param {number} lumpSum 지금 한 번에 갚는 목돈(우선순위 순서대로 배분)
   */
  function simulate(loans, strategy, extraMonthly, lumpSum) {
    var extra = Math.max(0, toNumber(extraMonthly));
    var lump = Math.max(0, toNumber(lumpSum));
    var items = [];
    (loans || []).forEach(function (raw) {
      var l = normalizeLoan(raw);
      if (l.balance > 0) {
        items.push({
          id: l.id, name: l.name, balance: l.balance, rate: l.rate, minPayment: l.minPayment,
          bal: l.balance, interest: 0, paid: 0, payoffMonth: null
        });
      }
    });

    var totalPrincipal = items.reduce(function (s, it) { return s + it.balance; }, 0);
    var result = {
      strategy: strategy,
      feasible: true,
      reason: '',
      months: 0,
      totalInterest: 0,
      totalPaid: 0,
      totalPrincipal: totalPrincipal,
      lumpSum: lump,
      extraMonthly: extra,
      monthlyBudget: items.reduce(function (s, it) { return s + it.minPayment; }, 0) + extra,
      order: [],
      perLoan: [],
      history: [{ month: 0, balance: round2(totalPrincipal) }]
    };

    if (!items.length) return result;

    var ordered = sortLoans(items, strategy);

    // 목돈 선납: 우선순위 순서대로 배분
    var rest = lump;
    ordered.forEach(function (it) {
      if (rest <= 0) return;
      var pay = Math.min(rest, it.bal);
      it.bal -= pay;
      it.paid += pay;
      rest -= pay;
      if (it.bal < 0.5) { it.bal = 0; it.payoffMonth = 0; }
    });

    function sumActive() {
      var s = 0;
      for (var i = 0; i < items.length; i++) if (items[i].bal > 0) s += items[i].bal;
      return s;
    }

    var month = 0;
    var prevTotal = sumActive();

    while (prevTotal > 0 && month < MAX_MONTHS) {
      month += 1;

      // 1) 이자 부과 (매월 복리: 연이자율 ÷ 12)
      for (var a = 0; a < items.length; a++) {
        var it0 = items[a];
        if (it0.bal > 0) {
          var int = it0.bal * it0.rate / 1200;
          it0.bal += int;
          it0.interest += int;
        }
      }

      // 2) 모든 대출에 월 최소 상환액
      var budget = result.monthlyBudget;
      for (var b = 0; b < items.length && budget > 0; b++) {
        var it1 = items[b];
        if (it1.bal <= 0) continue;
        var payMin = Math.min(it1.minPayment, it1.bal, budget);
        it1.bal -= payMin;
        budget -= payMin;
        it1.paid += payMin;
      }

      // 3) 남는 금액은 우선순위 순서대로 몰아서 상환
      for (var c = 0; c < ordered.length && budget > 0; c++) {
        var it2 = ordered[c];
        if (it2.bal <= 0) continue;
        var payX = Math.min(budget, it2.bal);
        it2.bal -= payX;
        budget -= payX;
        it2.paid += payX;
      }

      for (var d = 0; d < items.length; d++) {
        var it3 = items[d];
        if (it3.bal > 0 && it3.bal < 0.5) it3.bal = 0;
        if (it3.bal <= 0 && it3.payoffMonth === null) it3.payoffMonth = month;
      }

      var total = sumActive();
      result.history.push({ month: month, balance: round2(total) });

      if (total <= 0) break;

      // 잔액이 줄지 않으면(최소 상환액 ≤ 월 이자 등) 무한루프 방지
      if (total >= prevTotal - 1e-9) {
        result.feasible = false;
        result.reason = 'stagnant';
        break;
      }
      prevTotal = total;

      if (month >= MAX_MONTHS) {
        result.feasible = false;
        result.reason = 'max_months';
      }
    }

    result.months = month;
    result.totalInterest = items.reduce(function (s, it) { return s + it.interest; }, 0);
    result.totalPaid = items.reduce(function (s, it) { return s + it.paid; }, 0);
    result.order = ordered.map(function (it) {
      return {
        id: it.id, name: it.name, rate: it.rate, startBalance: it.balance,
        interest: it.interest, payoffMonth: it.payoffMonth
      };
    });
    result.perLoan = items.map(function (it) {
      return {
        id: it.id, name: it.name, rate: it.rate, balance: it.balance,
        interest: it.interest, payoffMonth: it.payoffMonth
      };
    });
    return result;
  }

  function round2(n) { return Math.round(n * 100) / 100; }

  /** 원리금균등 월 납입액 */
  function amortizationPayment(principal, annualRate, months) {
    var P = Math.max(0, toNumber(principal));
    var n = Math.round(toNumber(months));
    var r = Math.max(0, toNumber(annualRate)) / 1200;
    if (P <= 0 || n <= 0) return 0;
    if (r <= 0) return P / n;
    return P * r / (1 - Math.pow(1 + r, -n));
  }

  /** 최소 상환액만 냈을 때 남은 개월 수 추정 (대출 불러오기용) */
  function estimateRemainingMonths(loan) {
    var P = Math.max(0, toNumber(loan && loan.balance));
    var r = Math.max(0, toNumber(loan && loan.rate)) / 1200;
    var m = Math.max(0, toNumber(loan && loan.minPayment));
    if (P <= 0 || m <= 0) return 0;
    if (r <= 0) return Math.min(MAX_MONTHS, Math.ceil(P / m));
    if (m <= P * r) return MAX_MONTHS;
    var n = -Math.log(1 - (P * r) / m) / Math.log(1 + r);
    return clamp(Math.ceil(n), 1, MAX_MONTHS);
  }

  /**
   * 중도상환수수료 손익분기
   * @param {{amount:number, annualRate:number, remainingMonths:number, feeRate:number, feeMonths:number}} o
   *   feeMonths: 수수료 부과 기간이 남은 개월 수(0이면 수수료 면제)
   */
  function earlyRepayment(o) {
    o = o || {};
    var amount = Math.max(0, toNumber(o.amount));
    var annualRate = Math.max(0, toNumber(o.annualRate != null ? o.annualRate : o.rate));
    var remainingMonths = clamp(Math.round(toNumber(o.remainingMonths != null ? o.remainingMonths : o.months)), 0, MAX_MONTHS);
    var feeRate = clamp(toNumber(o.feeRate), 0, 100);
    var feeMonths = clamp(Math.round(toNumber(o.feeMonths)), 0, MAX_MONTHS);

    var out = {
      valid: false, amount: amount, annualRate: annualRate, remainingMonths: remainingMonths,
      feeRate: feeRate, feeMonths: feeMonths, feeExempt: feeMonths === 0,
      fee: 0, monthlyInterest: 0, savedSimple: 0, savedEqui: 0, payment: 0,
      netEqui: 0, netSimple: 0, breakEvenMonths: null,
      waitInterest: 0, savedAfterWait: 0, waitNet: 0, waitBetter: false,
      verdict: 'none', gain: 0, headline: '', detail: '', tip: ''
    };
    if (amount <= 0 || remainingMonths <= 0) {
      out.detail = '상환할 금액과 남은 기간(개월)을 1 이상 입력해 주세요.';
      return out;
    }
    out.valid = true;

    var r = annualRate / 1200;
    var fee = out.feeExempt ? 0 : amount * feeRate / 100;
    var monthlyInterest = amount * r;
    var savedSimple = amount * r * remainingMonths;
    var payment = amortizationPayment(amount, annualRate, remainingMonths);
    var savedEqui = payment * remainingMonths - amount;

    // 수수료 부과 기간이 끝날 때까지 기다렸다가 갚는 경우(수수료 0원)
    var waitMonths = Math.min(feeMonths, remainingMonths);
    var waitInterest = 0;
    var bal = amount;
    for (var m = 0; m < waitMonths; m++) {
      var i = bal * r;
      waitInterest += i;
      bal = bal + i - payment;
      if (bal < 0) bal = 0;
    }
    var savedAfterWait = savedEqui - waitInterest;

    var breakEven = null;
    if (fee <= 0) breakEven = 0;
    else if (monthlyInterest > 0) breakEven = Math.ceil(fee / monthlyInterest);
    else breakEven = Infinity;

    var netEqui = savedEqui - fee;
    var netSimple = savedSimple - fee;
    var waitNet = savedAfterWait;

    var verdict, gain, headline, detail, tip;
    if (fee <= 0) {
      verdict = 'good';
      gain = savedEqui;
      headline = '지금 갚는 게 유리해요 (약 ' + fmtWon(gain) + ' 이득)';
      detail = out.feeExempt
        ? '남은 수수료 부과 기간이 없어 수수료 0원이에요. 지금 갚으면 남은 기간 이자 ' + fmtWon(savedEqui) + '을 아낄 수 있어요.'
        : '수수료율이 0%예요. 지금 갚으면 남은 기간 이자 ' + fmtWon(savedEqui) + '을 아낄 수 있어요.';
    } else if (netEqui > 0.5) {
      verdict = 'good';
      gain = netEqui;
      headline = '지금 갚는 게 유리해요 (약 ' + fmtWon(gain) + ' 이득)';
      detail = '수수료 ' + fmtWon(fee) + '을 내더라도 남은 기간 이자 ' + fmtWon(savedEqui) + '을 아껴서 ' + fmtWon(gain) + '이 남아요.';
      if (feeMonths > 0 && feeMonths < remainingMonths && savedAfterWait > netEqui) {
        tip = feeMonths + '개월만 더 보유하면 수수료 부과 기간이 끝나요. 그때 갚으면 이자 ' + fmtWon(waitInterest) + '을 내고 수수료 ' + fmtWon(fee) + '을 면제받아 약 ' + fmtWon(savedAfterWait) + '을 아껴요 — 기다리는 쪽이 ' + fmtWon(savedAfterWait - netEqui) + ' 더 이득이에요.';
      }
    } else if (feeMonths > 0 && feeMonths < remainingMonths && savedAfterWait > 0.5) {
      verdict = 'wait';
      gain = savedAfterWait;
      headline = feeMonths + '개월 이상 보유 시 유리해요';
      detail = '지금 갚으면 수수료 ' + fmtWon(fee) + '이 이자 절감액 ' + fmtWon(savedEqui) + '보다 커요. 수수료 부과 기간(' + feeMonths + '개월)이 끝난 뒤 갚으면 수수료 0원으로 이자 ' + fmtWon(waitInterest) + '을 내고 약 ' + fmtWon(savedAfterWait) + '을 아껴요.';
    } else {
      verdict = 'bad';
      gain = netEqui;
      headline = '수수료가 더 커요';
      detail = '지금 갚으면 수수료 ' + fmtWon(fee) + '이 이자 절감액 ' + fmtWon(savedEqui) + '보다 ' + fmtWon(fee - savedEqui) + ' 커요. 수수료 부과 기간이 남아 있는 동안은 상환을 미루는 게 나아요.';
    }

    out.fee = fee;
    out.monthlyInterest = monthlyInterest;
    out.savedSimple = savedSimple;
    out.savedEqui = savedEqui;
    out.payment = payment;
    out.netEqui = netEqui;
    out.netSimple = netSimple;
    out.breakEvenMonths = breakEven;
    out.waitInterest = waitInterest;
    out.savedAfterWait = savedAfterWait;
    out.waitNet = waitNet;
    out.waitBetter = verdict === 'good' && fee > 0 && savedAfterWait > netEqui + 0.5;
    out.verdict = verdict;
    out.gain = gain;
    out.headline = headline;
    out.detail = detail;
    out.tip = tip || '';
    return out;
  }

  /** 입력값 경고 목록 */
  function validateLoans(loans) {
    var warnings = [];
    var active = (loans || []).filter(function (l) { return toNumber(l.balance) > 0; });
    (loans || []).forEach(function (l) {
      var name = l.name || '이름 없는 대출';
      if (toNumber(l.rate) < 0) warnings.push('「' + name + '」 연이자율은 0% 이상이어야 해요.');
      if (toNumber(l.rate) > 100) warnings.push('「' + name + '」 연이자율 ' + l.rate + '%가 너무 커요. % 단위(예: 15.9)로 적었는지 확인해 주세요.');
      if (toNumber(l.balance) > 0 && toNumber(l.minPayment) <= 0) warnings.push('「' + name + '」 월 최소 상환액이 0원이에요. 이 대출은 매달 추가 상환액이 있을 때만 줄어들어요.');
      if (toNumber(l.minPayment) > 0 && toNumber(l.minPayment) < toNumber(l.balance) * toNumber(l.rate) / 1200) warnings.push('「' + name + '」 월 최소 상환액(' + fmtWon(l.minPayment) + ')이 한 달 이자(' + fmtWon(toNumber(l.balance) * toNumber(l.rate) / 1200) + ')보다 적어요. 이대로는 잔액이 줄지 않아요.');
    });
    if (active.length) {
      var firstInterest = active.reduce(function (s, l) { return s + toNumber(l.balance) * toNumber(l.rate) / 1200; }, 0);
      var totalMin = active.reduce(function (s, l) { return s + Math.max(0, toNumber(l.minPayment)); }, 0);
      if (totalMin <= firstInterest) {
        warnings.push('월 최소 상환액 합계(' + fmtWon(totalMin) + ')가 한 달 이자 합계(' + fmtWon(firstInterest) + ')보다 적거나 같아요. 이대로는 원금이 줄지 않아 완납할 수 없어요.');
      }
    }
    return warnings;
  }

  function infeasibleMessage(res) {
    if (!res) return '';
    if (res.reason === 'stagnant') return '월 상환액이 이자보다 적어 잔액이 줄지 않아요. 최소 상환액이나 매달 추가 상환액을 늘려 주세요.';
    if (res.reason === 'max_months') return '600개월(50년) 안에 완납되지 않아요. 상환액을 늘려 보세요.';
    return '';
  }

  /* ========================================================================
     3. 상태 · 저장
     ======================================================================== */

  function sampleLoans() {
    return [
      { id: 'sample-cardloan', name: '카드론', balance: 9000000, rate: 15.9, minPayment: 250000, feeRate: 0.8, feeMonths: 6 },
      { id: 'sample-auto', name: '자동차 할부', balance: 8500000, rate: 4.9, minPayment: 250000, feeRate: 0.5, feeMonths: 3 },
      { id: 'sample-credit', name: '신용대출', balance: 6000000, rate: 6.5, minPayment: 400000, feeRate: 0.5, feeMonths: 12 }
    ];
  }

  function prepayFromLoan(loan, amount) {
    var l = normalizeLoan(loan);
    return {
      amount: Math.max(0, Math.min(amount == null ? l.balance : amount, l.balance)),
      rate: l.rate,
      months: estimateRemainingMonths(l) || 24,
      feeRate: l.feeRate,
      feeMonths: l.feeMonths
    };
  }

  function makeSampleState() {
    var loans = sampleLoans();
    var total = loans.reduce(function (s, l) { return s + l.balance; }, 0);
    return {
      version: 1,
      loans: loans,
      extraMonthly: 0,
      prepay: prepayFromLoan(loans[0], 3000000),
      startDebtManual: null,
      autoStartDebt: total,
      achievements: [],
      celebrated: [],
      quoteIdx: -1,
      tab: 'calc'
    };
  }

  function sanitizeState(raw) {
    if (!raw || typeof raw !== 'object') return makeSampleState();
    var st;
    st = {
      version: 1,
      loans: Array.isArray(raw.loans) ? raw.loans.slice(0, 30).map(normalizeLoan) : sampleLoans(),
      extraMonthly: clamp(Math.round(toNumber(raw.extraMonthly)), 0, 10000000),
      prepay: null,
      startDebtManual: (isNum(toNumber(raw.startDebtManual)) && toNumber(raw.startDebtManual) > 0) ? Math.round(toNumber(raw.startDebtManual)) : null,
      autoStartDebt: Math.max(0, Math.round(toNumber(raw.autoStartDebt))),
      achievements: [],
      celebrated: [],
      quoteIdx: isNum(raw.quoteIdx) ? Math.round(raw.quoteIdx) : -1,
      tab: raw.tab === 'cheer' ? 'cheer' : 'calc'
    };
    if (st.loans.length) {
      // id 중복 정리
      var seen = {};
      st.loans.forEach(function (l) {
        while (seen[l.id]) l.id = uid();
        seen[l.id] = true;
      });
    }
    var p = raw.prepay && typeof raw.prepay === 'object' ? raw.prepay : {};
    st.prepay = {
      amount: Math.max(0, Math.round(toNumber(p.amount))),
      rate: clamp(toNumber(p.rate), 0, 100),
      months: clamp(Math.round(toNumber(p.months)), 0, MAX_MONTHS),
      feeRate: clamp(toNumber(p.feeRate), 0, 100),
      feeMonths: clamp(Math.round(toNumber(p.feeMonths)), 0, MAX_MONTHS)
    };
    if (Array.isArray(raw.achievements)) {
      st.achievements = raw.achievements.slice(0, 500).map(function (a) {
        a = a || {};
        return {
          id: a.id ? String(a.id) : uid(),
          amount: Math.max(0, Math.round(toNumber(a.amount))),
          note: String(a.note == null ? '' : a.note).slice(0, 60),
          at: String(a.at || new Date().toISOString())
        };
      }).filter(function (a) { return a.amount > 0; });
    }
    if (Array.isArray(raw.celebrated)) {
      st.celebrated = raw.celebrated.filter(function (k) {
        return MILESTONES.some(function (m) { return m.key === k; });
      });
    }
    return st;
  }

  function loadState() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return makeSampleState();
      return sanitizeState(JSON.parse(raw));
    } catch (e) {
      return makeSampleState();
    }
  }

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  function totalBalance(loans) {
    return (loans || []).reduce(function (s, l) { return s + Math.max(0, toNumber(l.balance)); }, 0);
  }

  function effectiveStartDebt(st) {
    st = st || state;
    if (st.startDebtManual != null && st.startDebtManual > 0) return st.startDebtManual;
    return Math.max(st.autoStartDebt || 0, totalBalance(st.loans));
  }

  function computeProgress(st) {
    st = st || state;
    var loans = st.loans.filter(function (l) { return toNumber(l.balance) > 0; }).map(normalizeLoan);
    var total = totalBalance(loans);
    var extraSaved = st.achievements.reduce(function (s, a) { return s + a.amount; }, 0);
    var startDebt = effectiveStartDebt(st);
    var remaining = Math.max(0, total - extraSaved);
    var paidBack = Math.max(0, Math.min(startDebt, startDebt - remaining));
    var pct = startDebt > 0 ? Math.min(100, (paidBack / startDebt) * 100) : 0;
    var plan = simulate(loans, 'avalanche', st.extraMonthly, 0);
    var planSaved = simulate(loans, 'avalanche', st.extraMonthly, extraSaved);
    return {
      loansCount: loans.length,
      total: total,
      extraSaved: extraSaved,
      startDebt: startDebt,
      manual: st.startDebtManual != null && st.startDebtManual > 0,
      remaining: remaining,
      paidBack: paidBack,
      pct: pct,
      plan: plan,
      planSaved: planSaved
    };
  }

  function refreshAutoStart() {
    var total = totalBalance(state.loans);
    if (total > (state.autoStartDebt || 0)) state.autoStartDebt = total;
  }

  /* ========================================================================
     4. DOM 참조
     ======================================================================== */

  var state = null;
  var el = {};
  var toastTimer = null;

  function $(id) { return document.getElementById(id); }

  function cacheEls() {
    el.loanList = $('loanList');
    el.loanEmpty = $('loanEmpty');
    el.strategyResult = $('strategyResult');
    el.prepayResult = $('prepayResult');
    el.prepayLoanSelect = $('prepayLoanSelect');
    el.prepayAmount = $('prepayAmount');
    el.prepayRate = $('prepayRate');
    el.prepayMonths = $('prepayMonths');
    el.prepayFeeRate = $('prepayFeeRate');
    el.prepayFeeMonths = $('prepayFeeMonths');
    el.extraRange = $('extraRange');
    el.extraAmount = $('extraAmount');
    el.extraResult = $('extraResult');
    el.quoteText = $('quoteText');
    el.gaugeFill = $('gaugeFill');
    el.gaugePercent = $('gaugePercent');
    el.gaugeTrack = $('gaugeTrack');
    el.statStart = $('statStart');
    el.statPaid = $('statPaid');
    el.statRemain = $('statRemain');
    el.startDebtInput = $('startDebtInput');
    el.milestones = $('milestones');
    el.planSummary = $('planSummary');
    el.treatAmount = $('treatAmount');
    el.treatNote = $('treatNote');
    el.treatTotal = $('treatTotal');
    el.treatCount = $('treatCount');
    el.treatHistory = $('treatHistory');
    el.treatEmpty = $('treatEmpty');
    el.toast = $('toast');
    el.copyFallback = $('copyFallback');
    el.copyFallbackText = $('copyFallbackText');
    el.importFile = $('importFile');
    el.panelCalc = $('panel-calc');
    el.panelCheer = $('panel-cheer');
  }

  function showToast(msg, kind) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.className = 'toast' + (kind ? ' toast--' + kind : '');
    el.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.hidden = true; }, 3400);
  }

  /* ========================================================================
     5. 렌더 — 탭 1
     ======================================================================== */

  function loanColor(id) {
    var idx = 0;
    for (var i = 0; i < state.loans.length; i++) if (state.loans[i].id === id) { idx = i; break; }
    return LOAN_COLORS[idx % LOAN_COLORS.length];
  }

  function loanCardHtml(loan, i) {
    var color = LOAN_COLORS[i % LOAN_COLORS.length];
    return '' +
      '<article class="loan-card" data-id="' + esc(loan.id) + '" style="--loan-color:' + color + '">' +
        '<div class="loan-card-head">' +
          '<span class="loan-dot" aria-hidden="true"></span>' +
          '<label class="sr-only" for="loan-name-' + esc(loan.id) + '">대출 이름</label>' +
          '<input id="loan-name-' + esc(loan.id) + '" class="loan-name" data-field="name" data-kind="text" type="text" maxlength="24" value="' + esc(loan.name) + '" autocomplete="off">' +
          '<button class="loan-del" type="button" data-action="delete-loan" aria-label="' + esc(loan.name) + ' 삭제">✕</button>' +
        '</div>' +
        '<div class="loan-fields">' +
          '<label class="lfield"><span>남은 잔액</span><span class="lfield-box"><input data-field="balance" data-kind="money" inputmode="numeric" type="text" value="' + fmtNum(Math.round(loan.balance)) + '" autocomplete="off"><em>원</em></span></label>' +
          '<label class="lfield"><span>연이자율</span><span class="lfield-box"><input data-field="rate" data-kind="rate" inputmode="decimal" type="text" value="' + esc(String(loan.rate)) + '" autocomplete="off"><em>%</em></span></label>' +
          '<label class="lfield"><span>월 최소 상환액</span><span class="lfield-box"><input data-field="minPayment" data-kind="money" inputmode="numeric" type="text" value="' + fmtNum(Math.round(loan.minPayment)) + '" autocomplete="off"><em>원</em></span></label>' +
          '<label class="lfield"><span>중도상환수수료율</span><span class="lfield-box"><input data-field="feeRate" data-kind="rate" inputmode="decimal" type="text" value="' + esc(String(loan.feeRate)) + '" autocomplete="off"><em>%</em></span></label>' +
          '<label class="lfield"><span>수수료 부과 남은 개월</span><span class="lfield-box"><input data-field="feeMonths" data-kind="int" inputmode="numeric" type="text" value="' + esc(String(loan.feeMonths)) + '" autocomplete="off"><em>개월</em></span></label>' +
        '</div>' +
      '</article>';
  }

  function renderLoanList() {
    if (!el.loanList) return;
    el.loanList.innerHTML = state.loans.map(loanCardHtml).join('');
    if (el.loanEmpty) el.loanEmpty.hidden = state.loans.length > 0;
    if ($('loanCountPill')) $('loanCountPill').textContent = state.loans.length + '건';
    renderPrepayLoanSelect();
  }

  function renderPrepayLoanSelect() {
    if (!el.prepayLoanSelect) return;
    var cur = el.prepayLoanSelect.value;
    var opts = '<option value="">— 대출을 골라 자동 입력 —</option>';
    state.loans.forEach(function (l, i) {
      opts += '<option value="' + esc(l.id) + '">' + esc(l.name) + ' · 잔액 ' + fmtShort(l.balance) + ' · ' + l.rate + '%</option>';
    });
    el.prepayLoanSelect.innerHTML = opts;
    if (cur && state.loans.some(function (l) { return l.id === cur; })) el.prepayLoanSelect.value = cur;
  }

  function niceCeil(v) {
    if (!(v > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log(v) / Math.LN10));
    var f = v / p;
    var nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return nf * p;
  }

  function buildChartSvg(av, sn) {
    var W = 660, H = 250, padL = 62, padR = 16, padT = 16, padB = 32;
    var histA = av.history || [], histS = sn.history || [];
    var maxM = Math.max(histA.length - 1, histS.length - 1, 1);
    var maxBal = Math.max(histA[0] ? histA[0].balance : 0, histS[0] ? histS[0].balance : 0, 1);
    var nice = niceCeil(maxBal);
    var iw = W - padL - padR, ih = H - padT - padB;
    function x(m) { return padL + (m / maxM) * iw; }
    function y(b) { return padT + (1 - b / nice) * ih; }
    function line(hist) {
      return hist.map(function (p, i) { return (i ? 'L' : 'M') + x(p.month).toFixed(1) + ' ' + y(p.balance).toFixed(1); }).join(' ');
    }
    function area(hist) {
      if (!hist.length) return '';
      var last = hist[hist.length - 1];
      return line(hist) + ' L' + x(last.month).toFixed(1) + ' ' + y(0).toFixed(1) + ' L' + x(0).toFixed(1) + ' ' + y(0).toFixed(1) + ' Z';
    }
    var grid = '';
    for (var g = 0; g <= 4; g++) {
      var gv = nice * g / 4;
      var gy = y(gv).toFixed(1);
      grid += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" class="chart-grid"/>';
      grid += '<text x="' + (padL - 8) + '" y="' + (parseFloat(gy) + 4) + '" text-anchor="end" class="chart-tick">' + fmtShort(gv) + '</text>';
    }
    var xt = [];
    [0, Math.round(maxM / 3), Math.round(maxM * 2 / 3), maxM].forEach(function (m) {
      if (xt.indexOf(m) === -1) xt.push(m);
    });
    var xlabels = xt.map(function (m) {
      return '<text x="' + x(m).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" class="chart-tick">' + m + '개월</text>';
    }).join('');
    var endA = histA[histA.length - 1], endS = histS[histS.length - 1];
    return '' +
      '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="눈사태와 눈덩이 전략의 월별 남은 잔액 감소 추이">' +
        grid + xlabels +
        '<path d="' + area(histA) + '" class="chart-area chart-area--avalanche"/>' +
        '<path d="' + line(histA) + '" class="chart-line chart-line--avalanche"/>' +
        '<path d="' + line(histS) + '" class="chart-line chart-line--snowball"/>' +
        '<circle cx="' + x(endA.month).toFixed(1) + '" cy="' + y(endA.balance).toFixed(1) + '" r="4.5" class="chart-dot chart-dot--avalanche"/>' +
        '<circle cx="' + x(endS.month).toFixed(1) + '" cy="' + y(endS.balance).toFixed(1) + '" r="4" class="chart-dot chart-dot--snowball"/>' +
      '</svg>';
  }

  function timelineHtml(res) {
    var totalMonths = Math.max(res.months, 1);
    var prev = 0;
    var segs = '';
    var rows = '';
    res.order.forEach(function (o, i) {
      var end = o.payoffMonth == null ? totalMonths : o.payoffMonth;
      var w = Math.max(((end - prev) / totalMonths) * 100, 0);
      prev = Math.max(prev, end);
      if (w > 0) segs += '<span class="tl-seg" style="width:' + w.toFixed(2) + '%;background:' + loanColor(o.id) + '"></span>';
      rows += '' +
        '<li class="tl-item">' +
          '<span class="tl-rank" style="background:' + loanColor(o.id) + '">' + (i + 1) + '</span>' +
          '<span class="tl-name">' + esc(o.name) + '</span>' +
          '<span class="tl-meta">' + (o.payoffMonth != null ? o.payoffMonth + '개월차 완납' : '미완납') + ' · 이자 ' + fmtWon(o.interest) + '</span>' +
        '</li>';
    });
    return '<div class="tl-bar" aria-hidden="true">' + segs + '</div><ol class="tl-list">' + rows + '</ol>';
  }

  function compareCardHtml(kind, res, winner) {
    var isAv = kind === 'avalanche';
    var title = isAv ? '눈사태' : '눈덩이';
    var sub = isAv ? '고금리 우선' : '작은 잔액 우선';
    var icon = isAv ? '🏔' : '⛄';
    var first = res.order[0];
    var payoff = res.feasible
      ? '<strong>' + res.months + '개월</strong><small>' + completionLabel(res.months) + ' 완납</small>'
      : '<strong class="is-bad">완납 불가</strong><small>' + esc(infeasibleMessage(res)) + '</small>';
    return '' +
      '<article class="compare-card compare-card--' + kind + (winner ? ' is-winner' : '') + '">' +
        '<div class="compare-head">' +
          '<span class="compare-icon" aria-hidden="true">' + icon + '</span>' +
          '<div class="compare-title"><h3>' + title + '</h3><p>' + sub + '</p></div>' +
          (winner ? '<span class="winner-stamp">이자 절약</span>' : '') +
        '</div>' +
        '<dl class="compare-stats">' +
          '<div><dt>총 납부 이자</dt><dd>' + (res.feasible ? '<strong>' + fmtWon(res.totalInterest) + '</strong>' : '<strong class="is-bad">계산 불가</strong>') + '</dd></div>' +
          '<div><dt>완납까지</dt><dd>' + payoff + '</dd></div>' +
          '<div><dt>첫 번째 상환</dt><dd>' + (first ? '<strong>' + esc(first.name) + '</strong><small>연 ' + first.rate + '%</small>' : '-') + '</dd></div>' +
          '<div><dt>월 상환액</dt><dd><strong>' + fmtWon(res.monthlyBudget) + '</strong><small>최소 합계' + (res.lumpSum >= 0 ? ' + 추가' : '') + '</small></dd></div>' +
        '</dl>' +
      '</article>';
  }

  function verdictHtml(av, sn) {
    if (!av.feasible && !sn.feasible) {
      return '<div class="verdict-ribbon verdict-ribbon--warn">지금 입력한 상환액으로는 완납이 어려워요. 아래 안내를 확인해 주세요.</div>';
    }
    if (av.feasible && !sn.feasible) {
      return '<div class="verdict-ribbon">🏔 <b>눈사태(고금리 우선)</b> 순서로만 완납할 수 있어요. 눈덩이 순서는 잔액이 줄지 않아요.</div>';
    }
    if (!av.feasible && sn.feasible) {
      return '<div class="verdict-ribbon">⛄ <b>눈덩이(작은 잔액 우선)</b> 순서로만 완납할 수 있어요. 눈사태 순서는 잔액이 줄지 않아요.</div>';
    }
    var diff = sn.totalInterest - av.totalInterest;
    var mDiff = sn.months - av.months;
    var mText = mDiff === 0 ? '' : ' 완납은 ' + Math.abs(mDiff) + '개월 ' + (mDiff > 0 ? '더 빨라요.' : '더 느려요.');
    if (diff > 1) {
      return '<div class="verdict-ribbon">🏔 <b>눈사태</b>가 ⛄ 눈덩이보다 <b>' + fmtWon(diff) + '</b> 이자를 덜 내요.' + mText + '</div>';
    }
    if (diff < -1) {
      return '<div class="verdict-ribbon">⛄ <b>눈덩이</b>가 🏔 눈사태보다 <b>' + fmtWon(-diff) + '</b> 이자를 덜 내요.' + mText + '</div>';
    }
    return '<div class="verdict-ribbon">두 전략의 총 이자가 사실상 같아요.' + mText + ' 빨리 끝내는 느낌을 원하면 잔액 적은 대출부터(눈덩이)도 좋아요.</div>';
  }

  function renderCalc() {
    if (!el.strategyResult) return;
    var loans = state.loans.filter(function (l) { return toNumber(l.balance) > 0; }).map(normalizeLoan);
    var av = simulate(loans, 'avalanche', 0, 0);
    var sn = simulate(loans, 'snowball', 0, 0);

    var html = '';
    if (!loans.length) {
      html = '<div class="empty-card"><span aria-hidden="true">📒</span><p><strong>아직 적어 둔 대출이 없어요.</strong><br>위에서 ‘대출 추가’를 누르거나 ‘샘플로 초기화’를 눌러 예시로 바로 확인해 보세요.</p></div>';
    } else {
      var warnings = validateLoans(state.loans);
      if (warnings.length) {
        html += '<div class="warn-box" role="alert"><strong>확인해 주세요</strong><ul>' + warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></div>';
      }
      var winner = null;
      if (av.feasible && sn.feasible) {
        if (av.totalInterest < sn.totalInterest - 1) winner = 'avalanche';
        else if (sn.totalInterest < av.totalInterest - 1) winner = 'snowball';
        else winner = av.months <= sn.months ? 'avalanche' : 'snowball';
      } else if (av.feasible) winner = 'avalanche';
      else if (sn.feasible) winner = 'snowball';

      html += '<div class="compare-grid">' +
        compareCardHtml('avalanche', av, winner === 'avalanche') +
        compareCardHtml('snowball', sn, winner === 'snowball') +
        '</div>';
      html += verdictHtml(av, sn);

      if (av.history.length > 1 || sn.history.length > 1) {
        html += '<div class="chart-wrap">' +
          '<div class="chart-head"><h3>남은 잔액 감소 추이</h3>' +
          '<div class="chart-legend"><span><i class="lg lg--avalanche"></i>눈사태</span><span><i class="lg lg--snowball"></i>눈덩이</span></div></div>' +
          buildChartSvg(av, sn) +
          '</div>';
      }

      html += '<div class="tl-grid">' +
        '<div class="tl-card tl-card--avalanche"><h3>🏔 눈사태 상환 순서</h3>' + timelineHtml(av) + '</div>' +
        '<div class="tl-card tl-card--snowball"><h3>⛄ 눈덩이 상환 순서</h3>' + timelineHtml(sn) + '</div>' +
        '</div>';
      html += '<p class="disclaimer disclaimer--inline">' + esc(DISCLAIMER) + '</p>';
    }
    el.strategyResult.innerHTML = html;

    renderExtraResult(loans, av);
  }

  function renderExtraResult(loans, base) {
    if (!el.extraResult) return;
    var extra = state.extraMonthly;
    var ex = simulate(loans, 'avalanche', extra, 0);
    var html = '';
    if (!loans.length) {
      html = '<p class="hint">대출을 적어 주시면 매달 추가 상환의 효과를 보여 드려요.</p>';
      el.extraResult.innerHTML = html;
      return;
    }
    if (extra <= 0) {
      html = '<div class="extra-stats">' +
        '<div class="extra-big"><span>지금 완납까지</span><strong>' + (ex.feasible ? ex.months + '개월' : '완납 불가') + '</strong><em>' + (ex.feasible ? completionLabel(ex.months) + ' 완납' : '') + '</em></div>' +
        '<div class="extra-big"><span>총 납부 이자</span><strong>' + (ex.feasible ? fmtWon(ex.totalInterest) : '—') + '</strong></div>' +
        '</div>' +
        '<p class="hint">위 슬라이더나 금액을 올리면 <b>줄어드는 개월 수</b>와 <b>아끼는 총 이자</b>가 바로 보여요.</p>';
      el.extraResult.innerHTML = html;
      return;
    }
    if (!ex.feasible) {
      html = '<div class="warn-box warn-box--soft"><strong>매달 ' + fmtWon(extra) + '을 더해도 완납이 어려워요.</strong><p>' + esc(infeasibleMessage(ex)) + '</p></div>';
      el.extraResult.innerHTML = html;
      return;
    }
    if (!base.feasible) {
      html = '<div class="extra-stats">' +
        '<div class="extra-big"><span>매달 ' + fmtWon(extra) + ' 추가하면</span><strong>' + ex.months + '개월</strong><em>' + completionLabel(ex.months) + ' 완납</em></div>' +
        '<div class="extra-big"><span>총 납부 이자</span><strong>' + fmtWon(ex.totalInterest) + '</strong></div>' +
        '</div>' +
        '<p class="hint">기본 최소 상환액만으로는 잔액이 줄지 않지만, 이 추가 상환액이면 완납할 수 있어요.</p>';
      el.extraResult.innerHTML = html;
      return;
    }
    var savedMonths = base.months - ex.months;
    var savedInterest = base.totalInterest - ex.totalInterest;
    html = '<div class="extra-stats">' +
      '<div class="extra-big extra-big--hero"><span>완납까지</span><strong>' + base.months + '개월 → ' + ex.months + '개월</strong><em>' + (savedMonths > 0 ? '−' + savedMonths + '개월 단축' : '변화 없음') + '</em></div>' +
      '<div class="extra-big extra-big--hero"><span>아끼는 총 이자</span><strong>' + fmtWon(Math.max(0, savedInterest)) + '</strong><em>' + (savedInterest > 0 ? '이자 ' + (savedInterest / Math.max(1, base.totalInterest) * 100).toFixed(1) + '% 절약' : '') + '</em></div>' +
      '<div class="extra-big"><span>총 납부 이자</span><strong>' + fmtWon(base.totalInterest) + ' → ' + fmtWon(ex.totalInterest) + '</strong></div>' +
      '<div class="extra-big"><span>예상 완납</span><strong>' + completionLabel(base.months) + ' → ' + completionLabel(ex.months) + '</strong></div>' +
      '</div>' +
      '<p class="hint">눈사태(고금리 우선) 기준 · 매달 최소 상환액 합계 ' + fmtWon(base.monthlyBudget) + ' + 추가 ' + fmtWon(extra) + '</p>';
    el.extraResult.innerHTML = html;
  }

  /* ========================================================================
     6. 렌더 — 중도상환 손익분기
     ======================================================================== */

  function fillPrepayInputs() {
    var p = state.prepay;
    if (document.activeElement !== el.prepayAmount) el.prepayAmount.value = fmtNum(Math.round(p.amount));
    if (document.activeElement !== el.prepayRate) el.prepayRate.value = String(p.rate);
    if (document.activeElement !== el.prepayMonths) el.prepayMonths.value = String(p.months);
    if (document.activeElement !== el.prepayFeeRate) el.prepayFeeRate.value = String(p.feeRate);
    if (document.activeElement !== el.prepayFeeMonths) el.prepayFeeMonths.value = String(p.feeMonths);
  }

  function renderPrepayResult() {
    if (!el.prepayResult) return;
    var res = earlyRepayment(state.prepay);
    if (!res.valid) {
      el.prepayResult.innerHTML = '<p class="hint">' + esc(res.detail) + '</p>';
      return;
    }
    var badgeClass = res.verdict === 'good' ? 'good' : (res.verdict === 'wait' ? 'wait' : 'bad');
    var badgeIcon = res.verdict === 'good' ? '✓' : (res.verdict === 'wait' ? '⏳' : '⚠');
    var breakEven = res.breakEvenMonths === Infinity ? '회수 불가' : res.breakEvenMonths + '개월';
    var breakEvenNote = res.breakEvenMonths === Infinity
      ? '이자율이 0%라 수수료를 회수할 수 없어요.'
      : (res.fee <= 0 ? '수수료가 없어요.' : '월 이자 ' + fmtWon(res.monthlyInterest) + ' 기준');
    el.prepayResult.innerHTML = '' +
      '<div class="verdict-badge verdict-badge--' + badgeClass + '" data-verdict="' + res.verdict + '">' +
        '<span class="verdict-icon" aria-hidden="true">' + badgeIcon + '</span>' +
        '<span>' + esc(res.headline) + '</span>' +
      '</div>' +
      '<p class="verdict-sub">' + esc(res.detail) + '</p>' +
      '<div class="metric-grid">' +
        '<div class="metric"><span>중도상환수수료</span><strong>' + (res.feeExempt ? '0원 (면제)' : fmtWon(res.fee)) + '</strong></div>' +
        '<div class="metric"><span>절감 이자 · 원리금균등</span><strong>' + fmtWon(res.savedEqui) + '</strong></div>' +
        '<div class="metric"><span>절감 이자 · 단순</span><strong>' + fmtWon(res.savedSimple) + '</strong></div>' +
        '<div class="metric"><span>수수료 차감 후 이득</span><strong class="' + (res.netEqui >= 0 ? 'is-good' : 'is-bad') + '">' + fmtWon(res.netEqui) + '</strong></div>' +
        '<div class="metric"><span>손익분기 개월</span><strong>' + breakEven + '</strong><small>' + esc(breakEvenNote) + '</small></div>' +
      '</div>' +
      (res.tip ? '<p class="prepay-tip">💡 ' + esc(res.tip) + '</p>' : '') +
      '<p class="hint">절감 이자는 상환할 금액을 남은 기간 동안 그 이자율로 빌렸을 때 내는 이자예요. 실제 금융기관은 수수료를 남은 기간 비례로 계산하거나 면제할 수 있으니 약정서를 확인하세요.</p>';
  }

  /* ========================================================================
     7. 렌더 — 탭 2
     ======================================================================== */

  function renderQuote(forceNew) {
    if (!el.quoteText) return;
    var idx = state.quoteIdx;
    if (forceNew || idx < 0 || idx >= QUOTES.length) {
      var next = idx;
      var guard = 0;
      while (QUOTES.length > 1 && (next === idx || next < 0) && guard < 20) {
        next = Math.floor(Math.random() * QUOTES.length);
        guard++;
      }
      idx = next;
      state.quoteIdx = idx;
      saveState();
    }
    el.quoteText.textContent = QUOTES[idx];
    el.quoteText.setAttribute('data-quote-idx', String(idx));
  }

  function planSummaryHtml(pr) {
    var base = pr.plan, saved = pr.planSaved;
    if (!pr.loansCount) {
      return '<p class="hint">탭 1에서 대출을 적어 주시면 예상 남은 기간이 여기에 나타나요.</p>';
    }
    if (!base.feasible && pr.extraSaved <= 0) {
      return '<div class="warn-box warn-box--soft"><strong>예상 남은 기간을 계산할 수 없어요.</strong><p>' + esc(infeasibleMessage(base)) + '</p></div>';
    }
    var extraText = '눈사태(고금리 우선) 기준 · 월 최소 상환액' + (state.extraMonthly > 0 ? ' + 매달 ' + fmtWon(state.extraMonthly) : '') + (pr.extraSaved > 0 ? ' + 모은 돈 ' + fmtWon(pr.extraSaved) + '을 지금 한 번에' : '');
    var cells = '';
    if (pr.extraSaved > 0) {
      var dMonths = base.feasible ? base.months - saved.months : 0;
      var dInt = base.feasible ? base.totalInterest - saved.totalInterest : 0;
      var savedMonthsText = saved.months > 0 ? saved.months + '개월' : '완납!';
      var savedEta = completionLabel(saved.months) === '-' ? '완납' : completionLabel(saved.months);
      cells += '<div class="plan-cell"><span>예상 남은 기간</span><strong>' + (base.feasible ? base.months + '개월 → ' : '') + savedMonthsText + '</strong>' + (pr.extraSaved > 0 && base.feasible ? '<em>' + (dMonths > 0 ? '−' + dMonths + '개월 단축' : '변화 없음') + '</em>' : '') + '</div>';
      cells += '<div class="plan-cell"><span>남은 잔액</span><strong>' + fmtWon(pr.total) + ' → ' + fmtWon(pr.remaining) + '</strong><em>−' + fmtWon(Math.min(pr.extraSaved, pr.total)) + '</em></div>';
      cells += '<div class="plan-cell"><span>예상 완납</span><strong>' + savedEta + '</strong>' + (base.feasible ? '<em>원래 ' + completionLabel(base.months) + '</em>' : '') + '</div>';
      cells += '<div class="plan-cell"><span>남을 총 이자</span><strong>' + (base.feasible ? fmtWon(base.totalInterest) + ' → ' : '') + fmtWon(saved.totalInterest) + '</strong>' + (base.feasible && dInt > 0 ? '<em>−' + fmtWon(dInt) + '</em>' : '') + '</div>';
    } else {
      cells += '<div class="plan-cell"><span>예상 남은 기간</span><strong>' + base.months + '개월</strong></div>';
      cells += '<div class="plan-cell"><span>남은 잔액</span><strong>' + fmtWon(pr.total) + '</strong></div>';
      cells += '<div class="plan-cell"><span>예상 완납</span><strong>' + completionLabel(base.months) + '</strong></div>';
      cells += '<div class="plan-cell"><span>남을 총 이자</span><strong>' + fmtWon(base.totalInterest) + '</strong></div>';
    }
    return '<div class="plan-grid">' + cells + '</div><p class="hint">' + esc(extraText) + '</p>';
  }

  function renderMilestones(pct, newlyKeys) {
    if (!el.milestones) return;
    el.milestones.innerHTML = MILESTONES.map(function (m) {
      var done = pct >= m.pct - 1e-9 && (m.pct < 100 || pct >= 100 - 1e-9);
      var isNew = newlyKeys.indexOf(m.key) !== -1;
      return '' +
        '<li class="badge' + (done ? ' is-done' : '') + (isNew ? ' is-new' : '') + '" data-key="' + m.key + '" aria-label="' + esc(m.label + ' ' + m.pct + '%' + (done ? ' 달성' : ' 미달성')) + '">' +
          '<span class="badge-icon" aria-hidden="true">' + m.icon + '</span>' +
          '<span class="badge-pct">' + m.pct + '%</span>' +
          '<span class="badge-label">' + esc(m.label) + '</span>' +
          (done ? '<span class="badge-flag">달성!</span>' : '') +
        '</li>';
    }).join('');
  }

  function renderTreatHistory() {
    if (!el.treatHistory) return;
    var list = state.achievements.slice().reverse();
    el.treatHistory.innerHTML = list.map(function (a) {
      var d = new Date(a.at);
      var when = isNaN(d.getTime()) ? '' : ((d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()));
      return '' +
        '<li class="treat-item" data-id="' + esc(a.id) + '">' +
          '<span class="treat-amt">+' + fmtWon(a.amount) + '</span>' +
          '<span class="treat-note">' + (a.note ? esc(a.note) : '<span class="treat-note--muted">메모 없음</span>') + '</span>' +
          '<time class="treat-when">' + esc(when) + '</time>' +
          '<button type="button" class="treat-del" data-action="delete-treat" aria-label="' + fmtWon(a.amount) + ' 기록 삭제">삭제</button>' +
        '</li>';
    }).join('');
    if (el.treatEmpty) el.treatEmpty.hidden = state.achievements.length > 0;
  }

  function renderCheer(celebrate) {
    var pr = computeProgress();
    var achieved = MILESTONES.filter(function (m) {
      return pr.pct >= m.pct - 1e-9 && (m.pct < 100 || pr.pct >= 100 - 1e-9);
    }).map(function (m) { return m.key; });

    var prevCelebrated = state.celebrated || [];
    var newly = achieved.filter(function (k) { return prevCelebrated.indexOf(k) === -1; });
    // 진행률이 내려가면 다시 달성 축하할 수 있게 초기화
    state.celebrated = achieved.slice();

    if (newly.length) {
      saveState();
      if (celebrate) {
        var msgs = MILESTONES.filter(function (m) { return newly.indexOf(m.key) !== -1; }).map(function (m) {
          if (m.pct === 100) return '🎉 완납! 빚 탈출을 축하해요';
          if (m.pct === 1) return '🌱 첫걸음 달성! 1%를 갚았어요';
          return '🎉 ' + m.label + ' 달성! 빚의 ' + m.pct + '%를 갚았어요';
        });
        showToast(msgs.join(' · '), 'good');
      }
    }

    // 게이지
    var pctText = pr.pct.toFixed(1) + '%';
    if (el.gaugeFill) el.gaugeFill.style.width = Math.max(0, Math.min(100, pr.pct)).toFixed(2) + '%';
    if (el.gaugePercent) el.gaugePercent.textContent = pctText;
    if (el.gaugeTrack) el.gaugeTrack.setAttribute('aria-valuenow', pr.pct.toFixed(1));
    if (el.statStart) el.statStart.textContent = fmtWon(pr.startDebt);
    if (el.statPaid) el.statPaid.textContent = fmtWon(pr.paidBack);
    if (el.statRemain) el.statRemain.textContent = fmtWon(pr.remaining);

    if (el.startDebtInput && document.activeElement !== el.startDebtInput) {
      el.startDebtInput.value = fmtNum(Math.round(pr.startDebt));
    }
    if ($('startDebtMode')) {
      $('startDebtMode').textContent = pr.manual ? '직접 수정함' : '자동 (지금까지 본 최대 잔액 합)';
    }

    renderMilestones(pr.pct, newly);
    if (el.planSummary) el.planSummary.innerHTML = planSummaryHtml(pr);

    if (el.treatTotal) el.treatTotal.textContent = fmtWon(pr.extraSaved);
    if (el.treatCount) el.treatCount.textContent = state.achievements.length + '건';
    renderTreatHistory();
  }

  /* ========================================================================
     8. 렌더 — 슬롯(광고·통계) — 기본 전부 꺼짐, 외부 요청 0건
     ======================================================================== */

  function applySlots() {
    var cfg = window.DEBT_PAYOFF_CONFIG || {};

    // GoatCounter — enabled:true && siteCode 가 있을 때만 주입
    var gc = cfg.analytics && cfg.analytics.goatcounter;
    if (gc && gc.enabled === true && gc.siteCode) {
      var s = document.createElement('script');
      s.async = true;
      s.setAttribute('data-goatcounter', 'https://' + gc.siteCode + '.goatcounter.com/count');
      s.src = 'https://gc.zgo.at/count.js';
      document.head.appendChild(s);
    }

    // 유료 가이드
    var guideHost = $('paid-guide-slot');
    if (guideHost) {
      var g = cfg.paidGuide;
      if (g && g.enabled === true && g.url) {
        guideHost.hidden = false;
        guideHost.innerHTML = '<section class="promo-card promo-card--guide">' +
          (g.badge ? '<span class="promo-badge">' + esc(g.badge) + '</span>' : '') +
          '<h3>' + esc(g.title) + '</h3>' +
          '<p>' + esc(g.description) + '</p>' +
          (g.priceLabel ? '<p class="promo-price">' + esc(g.priceLabel) + ' <small>' + esc(g.priceNote || '') + '</small></p>' : '') +
          '<a class="promo-cta" href="' + esc(g.url) + '" target="_blank" rel="' + esc(g.rel || 'noopener') + '">' + esc(g.ctaLabel || '보러 가기') + '</a>' +
          (g.note ? '<p class="promo-note">' + esc(g.note) + '</p>' : '') +
          '</section>';
      } else {
        guideHost.hidden = true;
        guideHost.innerHTML = '';
      }
    }

    // 쿠팡 중간 팁 카드
    var midHost = $('coupang-mid-slot');
    if (midHost) {
      var cm = cfg.coupangMidBanner;
      if (cm && cm.enabled === true && cm.url) {
        midHost.hidden = false;
        midHost.innerHTML = '<section class="promo-card promo-card--coupang" id="coupang-mid-card">' +
          '<span class="promo-kicker">' + esc(cm.kicker || '') + '</span>' +
          '<h3>' + esc(cm.title) + '</h3>' +
          '<p>' + esc(cm.description) + '</p>' +
          '<a class="promo-cta" href="' + esc(cm.url) + '" target="_blank" rel="noopener sponsored" data-goatcounter-click="coupang:debt-payoff-strategy-calc-mid">' + esc(cm.ctaLabel || '살펴보기') + ' ↗</a>' +
          '<p class="promo-disclosure">' + esc(cm.disclosure) + '</p>' +
          '</section>';
      } else {
        midHost.hidden = true;
        midHost.innerHTML = '';
      }
    }

    // 쿠팡 하단 배너
    var bannerHost = $('coupang-banner-slot');
    if (bannerHost) {
      var cb = cfg.coupangBanner;
      if (cb && cb.enabled === true && cb.url) {
        bannerHost.hidden = false;
        bannerHost.innerHTML = '<section class="promo-card promo-card--banner" id="coupang-banner-card">' +
          '<span class="promo-badge">' + esc(cb.badge || '') + '</span>' +
          '<h3>' + esc(cb.title) + '</h3>' +
          '<p>' + esc(cb.description) + '</p>' +
          '<a class="promo-cta" href="' + esc(cb.url) + '" target="_blank" rel="noopener sponsored" data-goatcounter-click="coupang:debt-payoff-strategy-calc-bottom">' + esc(cb.ctaLabel || '쿠팡에서 보기') + ' ↗</a>' +
          '<p class="promo-disclosure">' + esc(cb.disclosure) + '</p>' +
          '</section>';
      } else {
        bannerHost.hidden = true;
        bannerHost.innerHTML = '';
      }
    }

    // 동적 슬롯 재렌더 후 GoatCounter 클릭 이벤트 재바인딩 (count.js 로드 전이면 count.js가 로드 시 바인딩)
    if (window.goatcounter && typeof window.goatcounter.bind_events === 'function') window.goatcounter.bind_events();
  }

  /* ========================================================================
     9. 동작 — 탭 · 대출 · 추가 상환 · 중도상환 · 성취 · 백업 · 복사
     ======================================================================== */

  function setTab(name, focusTab) {
    var tab = name === 'cheer' ? 'cheer' : 'calc';
    state.tab = tab;
    saveState();
    var isCalc = tab === 'calc';
    if (el.panelCalc) el.panelCalc.hidden = !isCalc;
    if (el.panelCheer) el.panelCheer.hidden = isCalc;
    ['calc', 'cheer'].forEach(function (t) {
      var btn = $('tab-btn-' + t);
      if (!btn) return;
      var on = t === tab;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.setAttribute('tabindex', on ? '0' : '-1');
      if (on && focusTab) btn.focus();
    });
  }

  function touchLoans(celebrate) {
    refreshAutoStart();
    saveState();
    renderCalc();
    renderCheer(celebrate);
  }

  function addLoan() {
    var loan = { id: uid(), name: '새 대출 ' + (state.loans.length + 1), balance: 1000000, rate: 5, minPayment: 100000, feeRate: 0, feeMonths: 0 };
    state.loans.push(loan);
    touchLoans(false);
    renderLoanList();
    var input = el.loanList.querySelector('.loan-card[data-id="' + loan.id + '"] .loan-name');
    if (input) { input.focus(); input.select(); }
    showToast('대출을 추가했어요. 이름과 금액을 적어 주세요.');
  }

  function deleteLoan(id) {
    var idx = -1;
    for (var i = 0; i < state.loans.length; i++) if (state.loans[i].id === id) { idx = i; break; }
    if (idx < 0) return;
    var name = state.loans[idx].name;
    state.loans.splice(idx, 1);
    touchLoans(false);
    renderLoanList();
    showToast('「' + name + '」을(를) 목록에서 지웠어요.');
  }

  function fillSampleLoans() {
    state.loans = sampleLoans();
    state.extraMonthly = 0;
    state.prepay = prepayFromLoan(state.loans[0], 3000000);
    state.autoStartDebt = totalBalance(state.loans);
    state.startDebtManual = null;
    state.achievements = [];
    state.celebrated = [];
    saveState();
    renderLoanList();
    fillPrepayInputs();
    syncExtraInputs();
    renderCalc();
    renderCheer(false);
    showToast('샘플 상태로 되돌렸어요. (대출 3건 · 기록 비움)');
  }

  function clearAll() {
    if (!window.confirm('대출 목록·작은 성취 기록을 모두 비울까요? 되돌리려면 백업 파일이 있어야 해요.')) return;
    state.loans = [];
    state.achievements = [];
    state.celebrated = [];
    state.extraMonthly = 0;
    state.autoStartDebt = 0;
    state.startDebtManual = null;
    saveState();
    renderLoanList();
    syncExtraInputs();
    renderCalc();
    renderCheer(false);
    showToast('수첩을 비웠어요.');
  }

  function syncExtraInputs() {
    var v = state.extraMonthly;
    if (el.extraRange && document.activeElement !== el.extraRange) el.extraRange.value = String(Math.min(2000000, v));
    if (el.extraAmount && document.activeElement !== el.extraAmount) el.extraAmount.value = fmtNum(v);
    var chips = document.querySelectorAll('.extra-chip');
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.toggle('is-active', Number(chips[i].getAttribute('data-amount')) === v);
    }
  }

  function setExtra(v, source) {
    var val = clamp(Math.round(toNumber(v) / 10000) * 10000, 0, 10000000);
    state.extraMonthly = val;
    saveState();
    if (!source || source !== 'range') { if (document.activeElement !== el.extraRange) el.extraRange.value = String(Math.min(2000000, val)); }
    if (!source || source !== 'number') { if (document.activeElement !== el.extraAmount) el.extraAmount.value = fmtNum(val); }
    var chips = document.querySelectorAll('.extra-chip');
    for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('is-active', Number(chips[i].getAttribute('data-amount')) === val);
    var loans = state.loans.filter(function (l) { return toNumber(l.balance) > 0; }).map(normalizeLoan);
    renderExtraResult(loans, simulate(loans, 'avalanche', 0, 0));
    renderCheer(false);
  }

  function loadLoanIntoPrepay(id) {
    var loan = null;
    for (var i = 0; i < state.loans.length; i++) if (state.loans[i].id === id) { loan = state.loans[i]; break; }
    if (!loan) return;
    state.prepay = prepayFromLoan(loan, Math.min(3000000, loan.balance));
    saveState();
    fillPrepayInputs();
    renderPrepayResult();
    showToast('「' + loan.name + '」 정보를 불러왔어요. 남은 기간은 최소 상환액 기준 추정치예요.');
  }

  function readPrepayInputs() {
    state.prepay = {
      amount: Math.max(0, Math.round(toNumber(el.prepayAmount.value))),
      rate: clamp(toNumber(el.prepayRate.value), 0, 100),
      months: clamp(Math.round(toNumber(el.prepayMonths.value)), 0, MAX_MONTHS),
      feeRate: clamp(toNumber(el.prepayFeeRate.value), 0, 100),
      feeMonths: clamp(Math.round(toNumber(el.prepayFeeMonths.value)), 0, MAX_MONTHS)
    };
    saveState();
    renderPrepayResult();
  }

  function addTreat(amount, note) {
    var amt = Math.round(toNumber(amount));
    if (!(amt > 0)) {
      showToast('보탤 금액을 1원 이상 입력해 주세요.');
      return false;
    }
    var rec = {
      id: uid(),
      amount: amt,
      note: String(note == null ? '' : note).trim().slice(0, 60),
      at: new Date().toISOString()
    };
    state.achievements.push(rec);
    saveState();
    renderCheer(true);
    return true;
  }

  function deleteTreat(id) {
    var idx = -1;
    for (var i = 0; i < state.achievements.length; i++) if (state.achievements[i].id === id) { idx = i; break; }
    if (idx < 0) return;
    state.achievements.splice(idx, 1);
    saveState();
    renderCheer(false);
    showToast('기록을 삭제했어요.');
  }

  function setStartDebtManual(value) {
    var v = Math.round(toNumber(value));
    state.startDebtManual = v > 0 ? v : null;
    saveState();
    renderCheer(false);
  }

  function exportBackup() {
    refreshAutoStart();
    saveState();
    var payload = JSON.stringify(state, null, 2);
    var blob = new Blob([payload], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var d = new Date();
    var a = document.createElement('a');
    a.href = url;
    a.download = '빚탈출수첩-백업-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    showToast('백업 파일(JSON)을 저장했어요.');
  }

  function importJsonText(text) {
    try {
      var parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.loans)) {
        showToast('백업 파일 형식이 아니에요. 이 수첩에서 저장한 JSON 파일을 골라 주세요.');
        return false;
      }
      state = sanitizeState(parsed);
      refreshAutoStart();
      saveState();
      renderAll();
      showToast('백업을 불러왔어요. (' + state.loans.length + '건 대출 · ' + state.achievements.length + '건 기록)');
      return true;
    } catch (e) {
      showToast('백업 파일을 읽을 수 없어요. 파일이 손상되지 않았는지 확인해 주세요.');
      return false;
    }
  }

  function buildSummary() {
    var st = state;
    var loans = st.loans.filter(function (l) { return toNumber(l.balance) > 0; }).map(normalizeLoan);
    var lines = [];
    lines.push('🧾 빚 탈출 수첩 · 대출 상환 전략 요약');
    lines.push('■ 등록 대출 ' + loans.length + '건 · 총 잔액 ' + fmtWon(totalBalance(loans)));
    if (loans.length) {
      var av = simulate(loans, 'avalanche', 0, 0);
      var sn = simulate(loans, 'snowball', 0, 0);
      lines.push('■ 눈사태(고금리 우선): ' + (av.feasible ? '총 이자 ' + fmtWon(av.totalInterest) + ' · ' + av.months + '개월 · ' + completionLabel(av.months) + ' 완납' : '완납 불가'));
      lines.push('■ 눈덩이(저잔액 우선): ' + (sn.feasible ? '총 이자 ' + fmtWon(sn.totalInterest) + ' · ' + sn.months + '개월 · ' + completionLabel(sn.months) + ' 완납' : '완납 불가'));
      if (av.feasible && sn.feasible) {
        var diff = sn.totalInterest - av.totalInterest;
        if (diff > 1) lines.push('→ 눈사태가 ' + fmtWon(diff) + ' 이자를 덜 내요.');
        else if (diff < -1) lines.push('→ 눈덩이가 ' + fmtWon(-diff) + ' 이자를 덜 내요.');
        else lines.push('→ 두 전략의 총 이자는 사실상 같아요.');
      }
      if (av.order.length) {
        lines.push('■ 상환 순서(눈사태): ' + av.order.map(function (o, i) {
          return (i + 1) + '. ' + o.name + '(' + (o.payoffMonth != null ? o.payoffMonth + '개월차' : '미완납') + ')';
        }).join(' → '));
      }
      if (st.extraMonthly > 0) {
        var ex = simulate(loans, 'avalanche', st.extraMonthly, 0);
        if (ex.feasible && av.feasible) {
          lines.push('■ 매달 ' + fmtWon(st.extraMonthly) + ' 추가 상환: ' + av.months + '개월 → ' + ex.months + '개월 (' + Math.max(0, av.months - ex.months) + '개월 단축), 이자 ' + fmtWon(Math.max(0, av.totalInterest - ex.totalInterest)) + ' 절감');
        } else if (ex.feasible) {
          lines.push('■ 매달 ' + fmtWon(st.extraMonthly) + ' 추가 상환: ' + ex.months + '개월에 완납 가능');
        }
      }
    }
    var pre = earlyRepayment(st.prepay);
    if (pre.valid) {
      lines.push('■ 중도상환 ' + fmtWon(pre.amount) + ': ' + pre.headline + ' · 수수료 ' + fmtWon(pre.fee) + ' · 절감 이자(원리금균등) ' + fmtWon(pre.savedEqui));
    }
    var pr = computeProgress(st);
    lines.push('■ 탈출 게이지: ' + pr.pct.toFixed(1) + '% (누적 상환 ' + fmtWon(pr.paidBack) + ' / 남은 잔액 ' + fmtWon(pr.remaining) + ' / 시작 부채 ' + fmtWon(pr.startDebt) + ')');
    if (pr.extraSaved > 0) lines.push('   · 오늘 아낀 돈 보탠 누적 ' + fmtWon(pr.extraSaved) + ' (' + st.achievements.length + '건)');
    lines.push('');
    lines.push(DISCLAIMER);
    return lines.join('\n');
  }

  function copySummary() {
    var text = buildSummary();
    var done = function (ok) {
      if (ok) showToast('요약을 복사했어요. 카톡·메모장에 붙여 넣어 보세요.');
      else showCopyFallback(text);
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(legacyCopy(text)); });
      } else {
        done(legacyCopy(text));
      }
    } catch (e) {
      done(legacyCopy(text));
    }
    return text;
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) {
      return false;
    }
  }

  function showCopyFallback(text) {
    if (!el.copyFallback) return;
    el.copyFallbackText.value = text;
    el.copyFallback.hidden = false;
    el.copyFallbackText.focus();
    el.copyFallbackText.select();
  }

  /* ========================================================================
     10. 이벤트 연결
     ======================================================================== */

  function bindEvents() {
    // 탭
    ['calc', 'cheer'].forEach(function (t) {
      var btn = $('tab-btn-' + t);
      if (btn) btn.addEventListener('click', function () { setTab(t); });
    });
    var tablist = document.querySelector('.tabbar');
    if (tablist) {
      tablist.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        setTab(state.tab === 'calc' ? 'cheer' : 'calc', true);
      });
    }

    // 대출 카드 (이벤트 위임)
    el.loanList.addEventListener('input', function (e) {
      var t = e.target;
      var field = t.getAttribute('data-field');
      if (!field) return;
      var card = t.closest('.loan-card');
      if (!card) return;
      var id = card.getAttribute('data-id');
      var loan = null;
      for (var i = 0; i < state.loans.length; i++) if (state.loans[i].id === id) { loan = state.loans[i]; break; }
      if (!loan) return;
      if (field === 'name') loan.name = t.value.slice(0, 24);
      else if (field === 'rate' || field === 'feeRate') loan[field] = toNumber(t.value);
      else loan[field] = Math.max(0, toNumber(t.value));
      touchLoans(false);
    });
    el.loanList.addEventListener('change', function (e) {
      var t = e.target;
      var kind = t.getAttribute('data-kind');
      if (!kind) return;
      if (kind === 'money') { t.value = fmtNum(Math.round(toNumber(t.value))); }
      else if (kind === 'int') { t.value = String(Math.round(toNumber(t.value))); }
    });
    el.loanList.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-action="delete-loan"]');
      if (!btn) return;
      var card = btn.closest('.loan-card');
      if (card) deleteLoan(card.getAttribute('data-id'));
    });

    $('btnAddLoan').addEventListener('click', addLoan);
    $('btnSampleLoans').addEventListener('click', fillSampleLoans);
    $('btnEmptyLoans') && $('btnEmptyLoans').addEventListener('click', clearAll);

    // 중도상환 입력
    ['prepayAmount', 'prepayRate', 'prepayMonths', 'prepayFeeRate', 'prepayFeeMonths'].forEach(function (id) {
      var inp = $(id);
      if (inp) inp.addEventListener('input', readPrepayInputs);
    });
    el.prepayAmount.addEventListener('change', function () { el.prepayAmount.value = fmtNum(Math.round(toNumber(el.prepayAmount.value))); });
    el.prepayLoanSelect.addEventListener('change', function () {
      if (this.value) loadLoanIntoPrepay(this.value);
    });

    // 월 추가 상환
    el.extraRange.addEventListener('input', function () { setExtra(this.value, 'range'); });
    el.extraAmount.addEventListener('input', function () {
      var v = clamp(Math.round(toNumber(this.value) / 10000) * 10000, 0, 10000000);
      state.extraMonthly = v;
      saveState();
      if (document.activeElement !== el.extraRange) el.extraRange.value = String(Math.min(2000000, v));
      var chips = document.querySelectorAll('.extra-chip');
      for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('is-active', Number(chips[i].getAttribute('data-amount')) === v);
      var loans = state.loans.filter(function (l) { return toNumber(l.balance) > 0; }).map(normalizeLoan);
      renderExtraResult(loans, simulate(loans, 'avalanche', 0, 0));
      renderCheer(false);
    });
    el.extraAmount.addEventListener('change', function () { this.value = fmtNum(state.extraMonthly); });
    var chips = document.querySelectorAll('.extra-chip');
    for (var c = 0; c < chips.length; c++) {
      chips[c].addEventListener('click', function () { setExtra(this.getAttribute('data-amount')); });
    }

    // 탭 2 — 응원 한 줄
    $('btnQuoteReroll').addEventListener('click', function () { renderQuote(true); });

    // 탈출 게이지 시작 부채
    el.startDebtInput.addEventListener('input', function () { setStartDebtManual(this.value); });
    el.startDebtInput.addEventListener('change', function () { this.value = fmtNum(Math.round(effectiveStartDebt())); });
    $('btnAutoStart').addEventListener('click', function () {
      state.startDebtManual = null;
      refreshAutoStart();
      saveState();
      renderCheer(false);
      showToast('시작 부채를 자동(지금까지 본 최대 잔액 합)으로 되돌렸어요.');
    });

    // 작은 성취
    var quick = document.querySelectorAll('.treat-quick');
    for (var q = 0; q < quick.length; q++) {
      quick[q].addEventListener('click', function () {
        var amt = Number(this.getAttribute('data-amount'));
        if (addTreat(amt, el.treatNote.value)) {
          el.treatNote.value = '';
          showToast('+' + fmtWon(amt) + ' 보탰어요. 남은 잔액에서 바로 빠졌어요.', 'good');
        }
      });
    }
    $('btnTreatAdd').addEventListener('click', function () {
      var amt = toNumber(el.treatAmount.value);
      if (addTreat(amt, el.treatNote.value)) {
        el.treatAmount.value = '';
        el.treatNote.value = '';
        showToast('+' + fmtWon(amt) + ' 보탰어요. 남은 잔액에서 바로 빠졌어요.', 'good');
      }
    });
    el.treatAmount.addEventListener('keydown', function (e) { if (e.key === 'Enter') $('btnTreatAdd').click(); });
    el.treatNote.addEventListener('keydown', function (e) { if (e.key === 'Enter') $('btnTreatAdd').click(); });
    el.treatHistory.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-action="delete-treat"]');
      if (!btn) return;
      var li = btn.closest('.treat-item');
      if (li) deleteTreat(li.getAttribute('data-id'));
    });

    // 도구 모음
    $('btnExport').addEventListener('click', exportBackup);
    $('btnImport').addEventListener('click', function () { el.importFile.click(); });
    el.importFile.addEventListener('change', function () {
      var f = this.files && this.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () { importJsonText(String(reader.result || '')); };
      reader.onerror = function () { showToast('파일을 읽지 못했어요. 다시 시도해 주세요.'); };
      reader.readAsText(f);
      this.value = '';
    });
    $('btnCopy').addEventListener('click', function () { copySummary(); });
    $('btnClear').addEventListener('click', clearAll);
    if ($('btnCopyFallbackClose')) {
      $('btnCopyFallbackClose').addEventListener('click', function () { el.copyFallback.hidden = true; });
    }
  }

  /* ========================================================================
     11. 초기화
     ======================================================================== */

  function renderAll() {
    renderLoanList();
    fillPrepayInputs();
    syncExtraInputs();
    renderCalc();
    renderPrepayResult();
    renderQuote(false);
    renderCheer(false);
    setTab(state.tab || 'calc');
  }

  function init() {
    cacheEls();
    state = loadState();
    refreshAutoStart();
    // 접속할 때마다 다른 응원 한 줄: 직전에 보던 문구는 피해서 새로 고른다
    var prevQuote = state.quoteIdx;
    var nextQuote = Math.floor(Math.random() * QUOTES.length);
    if (QUOTES.length > 1 && nextQuote === prevQuote) nextQuote = (nextQuote + 1 + Math.floor(Math.random() * (QUOTES.length - 1))) % QUOTES.length;
    state.quoteIdx = nextQuote;
    saveState();
    bindEvents();
    renderAll();
    applySlots();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* 공개 API (검증 스크립트·확장용) */
  window.DebtPayoff = {
    STORAGE_KEY: STORAGE_KEY,
    DISCLAIMER: DISCLAIMER,
    QUOTES: QUOTES,
    MILESTONES: MILESTONES,
    MAX_MONTHS: MAX_MONTHS,
    engine: {
      normalizeLoan: normalizeLoan,
      sortLoans: sortLoans,
      simulate: simulate,
      earlyRepayment: earlyRepayment,
      amortizationPayment: amortizationPayment,
      estimateRemainingMonths: estimateRemainingMonths,
      validateLoans: validateLoans,
      infeasibleMessage: infeasibleMessage
    },
    storage: {
      key: STORAGE_KEY,
      load: loadState,
      save: saveState,
      sample: makeSampleState,
      sanitize: sanitizeState
    },
    actions: {
      addTreat: addTreat,
      deleteTreat: deleteTreat,
      setExtra: setExtra,
      setTab: setTab,
      rerollQuote: function () { renderQuote(true); },
      exportBackup: exportBackup,
      importJsonText: importJsonText,
      copySummary: copySummary,
      buildSummary: buildSummary,
      fillSampleLoans: fillSampleLoans,
      addLoan: addLoan,
      deleteLoan: deleteLoan
    },
    computeProgress: computeProgress,
    getState: function () { return state; },
    setState: function (next) { state = sanitizeState(next); saveState(); renderAll(); }
  };
})();
