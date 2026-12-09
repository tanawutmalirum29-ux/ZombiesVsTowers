export function icon(name) {
  return `<i class="ico i-${name}" aria-hidden="true"></i>`;
}

export function currencyAmount(type, value, showUnit = false) {
  const diamond = type === "diamond";
  const unit = diamond ? "เพชร" : "เหรียญ";
  const number = Number(value).toLocaleString("en-US");
  return `<span class="currency-amount ${diamond ? "crystals" : "credit"}">${icon(diamond ? "gem" : "coin")}<b class="currency-value">${number}</b><span class="${showUnit ? "currency-unit" : "currency-unit-hidden"}"> ${unit}</span></span>`;
}

export function rewardAmounts(money, diamonds) {
  return [money && currencyAmount("money", money), diamonds && currencyAmount("diamond", diamonds)].filter(Boolean).join(" ");
}
