export type HotelTypeId = 'LARGE_HOTEL' | 'SMALL_HOTEL' | 'HOMESTAY'

export interface HotelTypeOption {
  id: HotelTypeId
  label: string
  subtitle: string
  maxSubsidy: number
}

export const HOTEL_TYPES: HotelTypeOption[] = [
  {
    id: 'LARGE_HOTEL',
    label: '觀光旅館 / 旅館業（60間以上）',
    subtitle: '單次上限 30 萬元｜3年最高 90 萬元',
    maxSubsidy: 300_000,
  },
  {
    id: 'SMALL_HOTEL',
    label: '觀光旅館 / 旅館業（未達60間）',
    subtitle: '單次上限 20 萬元｜3年最高 60 萬元',
    maxSubsidy: 200_000,
  },
  {
    id: 'HOMESTAY',
    label: '民宿',
    subtitle: '單次上限 10 萬元｜3年最高 30 萬元',
    maxSubsidy: 100_000,
  },
]

export interface ApplicationRoundOption {
  index: 1 | 2 | 3
  label: string
  yearLabel: string
  rocYear: string
  ratePercent: number
  rate: number
}

export const APPLICATION_ROUNDS: ApplicationRoundOption[] = [
  { index: 1, label: '第 1 次', yearLabel: '第一年', rocYear: '116年', ratePercent: 60, rate: 0.6 },
  { index: 2, label: '第 2 次', yearLabel: '第二年', rocYear: '117年', ratePercent: 50, rate: 0.5 },
  { index: 3, label: '第 3 次', yearLabel: '第三年', rocYear: '118年', ratePercent: 40, rate: 0.4 },
]

export type ItemCategory = 'EQUIPMENT' | 'SYSTEM'
export type BillingCycle = 'MONTHLY' | 'YEARLY'

export interface SubsidyItemDefinition {
  id: string
  number: number
  title: string
  category: ItemCategory
}

export const SUBSIDY_ITEMS: SubsidyItemDefinition[] = [
  { id: 'self_checkin', number: 6, title: '自助式入住櫃台', category: 'EQUIPMENT' },
  { id: 'ai_concierge', number: 7, title: 'AI虛擬管家', category: 'EQUIPMENT' },
  { id: 'service_robot', number: 8, title: '服務型機器人', category: 'EQUIPMENT' },
  { id: 'marketing_system', number: 9, title: '行銷整合系統', category: 'SYSTEM' },
  { id: 'pms_erp_system', number: 10, title: '企業資源管理或飯店管理等旅宿系統', category: 'SYSTEM' },
]

export interface SubsidyItemInput {
  def: SubsidyItemDefinition
  selected: boolean
  billingCycle: BillingCycle
  amountText: string
  setupFeeText: string
}

export interface BusinessInfo {
  hotelName: string
  contactName: string
  contactPhone: string
  roomCountText: string
  contactEmail: string
}

export interface LineContactInfo {
  lineId: string
  lineUrl: string
  customQrDataUrl: string | null
}

export interface YearBreakdown {
  round: ApplicationRoundOption
  cost: number
  preTaxCost: number
  rawSubsidy: number
  subsidy: number
  netCost: number
  isCapped: boolean
}

export interface SubsidyCalculationResult {
  hotelType: HotelTypeOption
  selectedItems: SubsidyItemInput[]
  yearBreakdowns: YearBreakdown[]
  threeYearTotalCost: number
  threeYearPreTaxCost: number
  threeYearTotalSubsidy: number
  threeYearNetCost: number
  avgMonthlyNetCost: number
  avgMonthlyGrossCost: number
  hasSelectedEquipment: boolean
  hasSelectedSystem: boolean
}

export function parseDigits(raw: string): number {
  const digits = raw.replace(/\D/g, '')
  return digits ? Number(digits) : 0
}

export function getItemAnnualFee(item: SubsidyItemInput): number {
  const unit = parseDigits(item.amountText)
  return item.billingCycle === 'MONTHLY' ? unit * 12 : unit
}

export function getItemSetupFee(item: SubsidyItemInput): number {
  return parseDigits(item.setupFeeText)
}

export function getItemTotalForYear(item: SubsidyItemInput, yearIndex: 1 | 2 | 3): number {
  const annual = getItemAnnualFee(item)
  const includeSetup = item.def.category === 'SYSTEM' && yearIndex === 1
  return annual + (includeSetup ? getItemSetupFee(item) : 0)
}

export function calculateSubsidy(
  hotelTypeId: HotelTypeId,
  isNonChinaBrand: boolean,
  items: SubsidyItemInput[],
): SubsidyCalculationResult {
  const hotelType = HOTEL_TYPES.find((h) => h.id === hotelTypeId) ?? HOTEL_TYPES[0]
  const selectedItems = items.filter((item) => item.selected)

  const yearBreakdowns: YearBreakdown[] = APPLICATION_ROUNDS.map((round) => {
    const cost = selectedItems.reduce((sum, item) => sum + getItemTotalForYear(item, round.index), 0)
    const preTaxCost = Math.round(cost / 1.05)
    const rawSubsidy = Math.round(preTaxCost * round.rate)
    const subsidy = isNonChinaBrand ? Math.min(rawSubsidy, hotelType.maxSubsidy) : 0
    const netCost = Math.max(0, cost - subsidy)
    const isCapped = isNonChinaBrand && cost > 0 && rawSubsidy >= hotelType.maxSubsidy
    return { round, cost, preTaxCost, rawSubsidy, subsidy, netCost, isCapped }
  })

  const threeYearTotalCost = yearBreakdowns.reduce((sum, y) => sum + y.cost, 0)
  const threeYearPreTaxCost = yearBreakdowns.reduce((sum, y) => sum + y.preTaxCost, 0)
  const threeYearTotalSubsidy = yearBreakdowns.reduce((sum, y) => sum + y.subsidy, 0)
  const threeYearNetCost = Math.max(0, threeYearTotalCost - threeYearTotalSubsidy)
  const avgMonthlyNetCost = Math.round(threeYearNetCost / 36)
  const avgMonthlyGrossCost = Math.round(threeYearTotalCost / 36)

  return {
    hotelType,
    selectedItems,
    yearBreakdowns,
    threeYearTotalCost,
    threeYearPreTaxCost,
    threeYearTotalSubsidy,
    threeYearNetCost,
    avgMonthlyNetCost,
    avgMonthlyGrossCost,
    hasSelectedEquipment: selectedItems.some((i) => i.def.category === 'EQUIPMENT'),
    hasSelectedSystem: selectedItems.some((i) => i.def.category === 'SYSTEM'),
  }
}

export function formatCurrency(amount: number): string {
  return `NT$ ${Math.round(amount).toLocaleString('zh-TW')}`
}

export function formatWan(amount: number): string {
  return `${Math.round(amount / 10_000)}萬`
}

export function buildEmailSubject(businessInfo: BusinessInfo): string {
  const hotel = businessInfo.hotelName.trim()
  return hotel ? `森福德旅宿e管家補助試算 - ${hotel}` : '森福德旅宿e管家補助試算'
}

export function buildSummaryText(
  businessInfo: BusinessInfo,
  lineContact: LineContactInfo,
  isNonChinaBrand: boolean,
  calc: SubsidyCalculationResult,
): string {
  const lines: string[] = []
  const greeting = businessInfo.contactName.trim()
    ? `${businessInfo.contactName.trim()} 您好：`
    : businessInfo.hotelName.trim()
      ? `${businessInfo.hotelName.trim()} 您好：`
      : '您好：'

  lines.push(greeting)
  lines.push('【森福德旅宿e管家補助試算】')
  lines.push('檢附貴旅宿「116–118年旅宿業導入智慧化設備或系統補助」三年試算確認信及簡介圖片，摘要如下：')
  lines.push('')

  const infoLines: string[] = []
  if (businessInfo.hotelName.trim()) infoLines.push(`旅宿名稱：${businessInfo.hotelName.trim()}`)
  if (businessInfo.contactName.trim()) infoLines.push(`聯絡人：${businessInfo.contactName.trim()}`)
  if (businessInfo.contactPhone.trim()) infoLines.push(`連絡電話：${businessInfo.contactPhone.trim()}`)
  if (businessInfo.roomCountText.trim()) infoLines.push(`房間間數：${businessInfo.roomCountText.trim()} 間`)

  if (infoLines.length > 0) {
    lines.push('【業者資訊】')
    lines.push(...infoLines)
    lines.push('')
  }

  lines.push(`【三年補助試算（${calc.hotelType.label}｜依未稅金額計算）】`)
  if (!isNonChinaBrand) {
    lines.push('※ 注意：依規定不得使用大陸廠牌，目前補助金額為 NT$ 0')
  }
  calc.yearBreakdowns.forEach((yb) => {
    const capTag = yb.isCapped ? '（已達上限）' : ''
    lines.push(
      `${yb.round.yearLabel}（未稅×${yb.round.ratePercent}%）：含稅 ${formatCurrency(yb.cost)}（未稅 ${formatCurrency(yb.preTaxCost)}）｜補助 ${formatCurrency(yb.subsidy)}${capTag}｜自付 ${formatCurrency(yb.netCost)}`,
    )
  })
  lines.push('')
  lines.push('【三年總計】')
  lines.push(`合計花費（含稅）：${formatCurrency(calc.threeYearTotalCost)}（未稅 ${formatCurrency(calc.threeYearPreTaxCost)}）`)
  lines.push(`合計補助（依未稅計算）：${formatCurrency(calc.threeYearTotalSubsidy)}`)
  lines.push(`實付淨成本：${formatCurrency(calc.threeYearNetCost)}`)
  lines.push(`補助後平均每月成本：${formatCurrency(calc.avgMonthlyNetCost)} / 月`)

  if (calc.selectedItems.length > 0) {
    lines.push('')
    lines.push('【已勾選導入項目】')
    calc.selectedItems.forEach((item) => {
      const unit = parseDigits(item.amountText)
      const annual = getItemAnnualFee(item)
      const setup = getItemSetupFee(item)
      const feeDesc =
        item.billingCycle === 'MONTHLY'
          ? `月繳 ${formatCurrency(unit)} × 12個月 = ${formatCurrency(annual)}/年`
          : `年繳 ${formatCurrency(annual)}/年`
      const setupDesc =
        item.def.category === 'SYSTEM' && setup > 0
          ? ` ＋ 第一年一次性建置費 ${formatCurrency(setup)}`
          : ''
      lines.push(`- ${item.def.number}. ${item.def.title}：${feeDesc}${setupDesc}`)
    })
  }

  lines.push('')
  lines.push('【掃描加入業務顧問LINE】')
  lines.push('系統效能評估｜申請補助輔導｜試算補助金額')
  if (lineContact.lineId.trim()) lines.push(`LINE ID：${lineContact.lineId.trim()}`)
  if (lineContact.lineUrl.trim()) lines.push(`加入 LINE：${lineContact.lineUrl.trim()}`)

  return lines.join('\n')
}
