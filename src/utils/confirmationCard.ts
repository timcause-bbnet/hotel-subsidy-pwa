import {
  BusinessInfo,
  LineContactInfo,
  SubsidyCalculationResult,
  formatCurrency,
  formatWan,
  getItemAnnualFee,
  getItemSetupFee,
  getItemTotalForYear,
  parseDigits,
} from '../types/subsidy'

const CARD_WIDTH = 1080
const PAGE_PAD = 44
const FONT_STACK = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif'

const imageCache = new Map<string, HTMLImageElement>()

function loadImage(src: string): Promise<HTMLImageElement | null> {
  const cached = imageCache.get(src)
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached)
  }
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      imageCache.set(src, img)
      resolve(img)
    }
    img.onerror = () => resolve(null)
    img.src = src
  })
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let current = ''
  for (const ch of text) {
    const test = current + ch
    if (ctx.measureText(test).width > maxWidth && current.length > 0) {
      lines.push(current)
      current = ch
    } else {
      current = test
    }
  }
  if (current) lines.push(current)
  return lines
}

function drawWhiteCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  drawRoundedRect(ctx, x, y, w, h, 20)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()
  ctx.strokeStyle = '#E2E8F0'
  ctx.lineWidth = 2
  ctx.stroke()
}

function drawSectionHeader(ctx: CanvasRenderingContext2D, x: number, y: number, title: string) {
  drawRoundedRect(ctx, x, y - 24, 8, 28, 4)
  ctx.fillStyle = '#005B82'
  ctx.fill()
  ctx.fillStyle = '#0F172A'
  ctx.font = `700 28px ${FONT_STACK}`
  ctx.textAlign = 'left'
  ctx.fillText(title, x + 20, y)
}

export async function renderConfirmationCardDataUrl(
  businessInfo: BusinessInfo,
  lineContact: LineContactInfo,
  isNonChinaBrand: boolean,
  calc: SubsidyCalculationResult,
): Promise<string> {
  const qrSrc = lineContact.customQrDataUrl || './default-line-qr.png'
  const qrImg = await loadImage(qrSrc)

  const infoRows: Array<[string, string]> = []
  if (businessInfo.hotelName.trim()) infoRows.push(['旅宿名稱', businessInfo.hotelName.trim()])
  if (businessInfo.contactName.trim()) infoRows.push(['聯絡人', businessInfo.contactName.trim()])
  if (businessInfo.contactPhone.trim()) infoRows.push(['連絡電話', businessInfo.contactPhone.trim()])
  if (businessInfo.roomCountText.trim()) infoRows.push(['房間間數', `${businessInfo.roomCountText.trim()} 間`])
  if (businessInfo.contactEmail.trim()) infoRows.push(['Email', businessInfo.contactEmail.trim()])

  const checklistRaw: string[] = []
  if (calc.hasSelectedEquipment) {
    checklistRaw.push(
      '• 設備類（6～8項）：須檢附廠牌切結書、產品規格說明書（或原廠型錄／購置證明）、當年度支出憑證，並符合應有功能一覽表（不得使用大陸廠牌）。',
    )
  }
  if (calc.hasSelectedSystem) {
    checklistRaw.push(
      '• 系統類（9～10項）：須檢附合約書影本、至少 3 個月以上系統使用紀錄（含旅宿名稱及起訖日期），並須採用觀光署公告核定廠商。',
    )
  }

  // Measure checklist height with temporary canvas
  const measureCanvas = document.createElement('canvas')
  const mctx = measureCanvas.getContext('2d')!
  mctx.font = `400 24px ${FONT_STACK}`
  const contentWidth = CARD_WIDTH - PAGE_PAD * 2
  const wrappedChecklist = checklistRaw.map((text) => wrapTextLines(mctx, text, contentWidth - 64))

  const headerH = 264
  const infoCardH = infoRows.length > 0 ? 86 + infoRows.length * 44 + 22 : 0
  const threeYearCardH = isNonChinaBrand ? 490 : 542
  const summaryHighlightH = 278
  const itemCardH =
    calc.selectedItems.length === 0
      ? 148
      : 92 +
        calc.selectedItems.reduce((sum, item) => {
          const hasSetup = item.def.category === 'SYSTEM' && getItemSetupFee(item) > 0
          return sum + (hasSetup ? 142 : 112)
        }, 0) +
        20
  const checklistH =
    wrappedChecklist.length === 0
      ? 0
      : 84 + wrappedChecklist.reduce((sum, lines) => sum + lines.length * 34 + 14, 0) + 18
  const lineCardH = 336
  const footerH = 74

  const totalHeight = Math.max(
    1400,
    headerH +
      28 +
      (infoCardH > 0 ? infoCardH + 24 : 0) +
      threeYearCardH +
      24 +
      summaryHighlightH +
      24 +
      itemCardH +
      24 +
      (checklistH > 0 ? checklistH + 24 : 0) +
      lineCardH +
      footerH,
  )

  const canvas = document.createElement('canvas')
  canvas.width = CARD_WIDTH
  canvas.height = totalHeight
  const ctx = canvas.getContext('2d')!

  // Background
  ctx.fillStyle = '#F1F5F9'
  ctx.fillRect(0, 0, CARD_WIDTH, totalHeight)

  // 1. Header Banner
  const headerGrad = ctx.createLinearGradient(0, 0, CARD_WIDTH, headerH)
  headerGrad.addColorStop(0, '#003B56')
  headerGrad.addColorStop(1, '#0B6E99')
  ctx.fillStyle = headerGrad
  ctx.fillRect(0, 0, CARD_WIDTH, headerH)

  ctx.fillStyle = '#F5B731'
  drawRoundedRect(ctx, PAGE_PAD, 52, 96, 8, 4)
  ctx.fill()

  ctx.fillStyle = '#FFFFFF'
  ctx.font = `800 46px ${FONT_STACK}`
  ctx.textAlign = 'left'
  ctx.fillText('森福德旅宿e管家補助試算', PAGE_PAD, 122)

  ctx.fillStyle = '#D8EEF8'
  ctx.font = `400 26px ${FONT_STACK}`
  ctx.fillText('B、導入智慧化設備或系統（116–118年｜三年最高補助三次）', PAGE_PAD, 168)

  drawRoundedRect(ctx, PAGE_PAD, 194, 570, 44, 22)
  ctx.fillStyle = 'rgba(255,255,255,0.18)'
  ctx.fill()
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `700 23px ${FONT_STACK}`
  ctx.fillText(
    `${calc.hotelType.label}｜單次上限 ${formatWan(calc.hotelType.maxSubsidy)}`,
    PAGE_PAD + 20,
    224,
  )

  const today = new Date()
  const dateStr = `${today.getFullYear()}/${String(today.getMonth() + 1).padStart(2, '0')}/${String(today.getDate()).padStart(2, '0')}`
  ctx.fillStyle = '#B8DCEB'
  ctx.font = `400 22px ${FONT_STACK}`
  ctx.textAlign = 'right'
  ctx.fillText(`試算日期：${dateStr}`, CARD_WIDTH - PAGE_PAD, 224)
  ctx.textAlign = 'left'

  let y = headerH + 28

  // 2. Business Info Card
  if (infoRows.length > 0) {
    drawWhiteCard(ctx, PAGE_PAD, y, contentWidth, infoCardH)
    drawSectionHeader(ctx, PAGE_PAD + 30, y + 48, '業者基本資料')
    let rowY = y + 96
    infoRows.forEach(([label, value]) => {
      ctx.fillStyle = '#64748B'
      ctx.font = `400 25px ${FONT_STACK}`
      ctx.fillText(label, PAGE_PAD + 30, rowY)
      ctx.fillStyle = '#0F172A'
      ctx.font = `700 26px ${FONT_STACK}`
      ctx.fillText(value, PAGE_PAD + 210, rowY)
      rowY += 44
    })
    y += infoCardH + 24
  }

  // 3. Three-Year Breakdown Card
  drawWhiteCard(ctx, PAGE_PAD, y, contentWidth, threeYearCardH)
  drawSectionHeader(ctx, PAGE_PAD + 30, y + 48, '三年分期補助試算（依未稅金額 × 補助比例）')

  if (!isNonChinaBrand) {
    drawRoundedRect(ctx, PAGE_PAD + 30, y + 66, contentWidth - 60, 48, 12)
    ctx.fillStyle = '#FEE2E2'
    ctx.fill()
    ctx.fillStyle = '#B91C1C'
    ctx.font = `700 23px ${FONT_STACK}`
    ctx.fillText('注意：依規定不得使用大陸廠牌，目前補助金額為 NT$ 0', PAGE_PAD + 48, y + 98)
  }

  const colGap = 18
  const innerLeft = PAGE_PAD + 30
  const innerW = contentWidth - 60
  const colW = (innerW - colGap * 2) / 3
  const colTop = y + (isNonChinaBrand ? 82 : 132)
  const colH = y + threeYearCardH - 26 - colTop

  calc.yearBreakdowns.forEach((yb, idx) => {
    const left = innerLeft + idx * (colW + colGap)
    const cardBg = idx === 0 ? '#EBF5FB' : idx === 1 ? '#F0F7FA' : '#F5F9FC'
    const accent = idx === 0 ? '#005B82' : idx === 1 ? '#0E7490' : '#33658A'

    drawRoundedRect(ctx, left, colTop, colW, colH, 18)
    ctx.fillStyle = cardBg
    ctx.fill()
    ctx.strokeStyle = '#CBD5E1'
    ctx.lineWidth = 2
    ctx.stroke()

    drawRoundedRect(ctx, left + 16, colTop + 16, colW - 32, 46, 10)
    ctx.fillStyle = accent
    ctx.fill()
    ctx.fillStyle = '#FFFFFF'
    ctx.font = `700 24px ${FONT_STACK}`
    ctx.textAlign = 'center'
    ctx.fillText(`${yb.round.yearLabel}（${yb.round.ratePercent}%）`, left + colW / 2, colTop + 47)
    ctx.textAlign = 'left'

    ctx.fillStyle = '#64748B'
    ctx.font = `400 21px ${FONT_STACK}`
    ctx.fillText('預估可補助', left + 18, colTop + 98)

    ctx.fillStyle = accent
    ctx.font = `800 30px ${FONT_STACK}`
    ctx.fillText(formatCurrency(yb.subsidy), left + 18, colTop + 138)

    if (yb.isCapped) {
      ctx.fillStyle = '#B45309'
      ctx.font = `700 19px ${FONT_STACK}`
      ctx.fillText(`已達上限 ${formatWan(calc.hotelType.maxSubsidy)}`, left + 18, colTop + 168)
    }

    ctx.beginPath()
    ctx.moveTo(left + 18, colTop + 188)
    ctx.lineTo(left + colW - 18, colTop + 188)
    ctx.strokeStyle = '#CBD5E1'
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.fillStyle = '#64748B'
    ctx.font = `400 20px ${FONT_STACK}`
    ctx.fillText('年度投入（含稅）', left + 18, colTop + 218)
    ctx.fillStyle = '#1E293B'
    ctx.font = `700 22px ${FONT_STACK}`
    ctx.fillText(formatCurrency(yb.cost), left + 18, colTop + 246)

    ctx.fillStyle = '#64748B'
    ctx.font = `400 20px ${FONT_STACK}`
    ctx.fillText('未稅金額（÷1.05）', left + 18, colTop + 278)
    ctx.fillStyle = '#475569'
    ctx.font = `600 21px ${FONT_STACK}`
    ctx.fillText(formatCurrency(yb.preTaxCost), left + 18, colTop + 306)

    ctx.fillStyle = '#64748B'
    ctx.font = `400 20px ${FONT_STACK}`
    ctx.fillText('業者自付', left + 18, colTop + 338)
    ctx.fillStyle = '#1E293B'
    ctx.font = `700 22px ${FONT_STACK}`
    ctx.fillText(formatCurrency(yb.netCost), left + 18, colTop + 366)
  })

  y += threeYearCardH + 24

  // 4. Three-Year Grand Summary Card
  const sumGrad = ctx.createLinearGradient(PAGE_PAD, y, CARD_WIDTH - PAGE_PAD, y + summaryHighlightH)
  sumGrad.addColorStop(0, '#0F2942')
  sumGrad.addColorStop(1, '#134E6F')
  drawRoundedRect(ctx, PAGE_PAD, y, contentWidth, summaryHighlightH, 22)
  ctx.fillStyle = sumGrad
  ctx.fill()

  ctx.fillStyle = '#CFE8F5'
  ctx.font = `700 26px ${FONT_STACK}`
  ctx.fillText('三年總計與平均每月成本分析（36 個月攤提）', PAGE_PAD + 32, y + 48)

  const leftX = PAGE_PAD + 32
  const rightX = PAGE_PAD + contentWidth / 2 + 12

  ctx.fillStyle = '#A7D3E8'
  ctx.font = `400 22px ${FONT_STACK}`
  ctx.fillText('三年合計總花費（含稅）', leftX, y + 98)
  ctx.fillText('三年合計可補助（未稅試算）', rightX, y + 98)

  ctx.fillStyle = '#FFFFFF'
  ctx.font = `800 34px ${FONT_STACK}`
  ctx.fillText(formatCurrency(calc.threeYearTotalCost), leftX, y + 140)

  ctx.fillStyle = '#FFD166'
  ctx.font = `800 38px ${FONT_STACK}`
  ctx.fillText(formatCurrency(calc.threeYearTotalSubsidy), rightX, y + 142)

  ctx.beginPath()
  ctx.moveTo(leftX, y + 164)
  ctx.lineTo(CARD_WIDTH - PAGE_PAD - 32, y + 164)
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'
  ctx.lineWidth = 1.5
  ctx.stroke()

  ctx.fillStyle = '#A7D3E8'
  ctx.font = `400 22px ${FONT_STACK}`
  ctx.fillText('三年實付淨成本', leftX, y + 202)
  ctx.fillText('補助後平均每月成本', rightX, y + 202)

  ctx.fillStyle = '#FFFFFF'
  ctx.font = `800 34px ${FONT_STACK}`
  ctx.fillText(formatCurrency(calc.threeYearNetCost), leftX, y + 244)

  ctx.fillStyle = '#7CF2B8'
  ctx.font = `800 36px ${FONT_STACK}`
  ctx.fillText(`${formatCurrency(calc.avgMonthlyNetCost)} / 月`, rightX, y + 246)

  y += summaryHighlightH + 24

  // 5. Selected Items Breakdown (strictly selected items only)
  drawWhiteCard(ctx, PAGE_PAD, y, contentWidth, itemCardH)
  drawSectionHeader(ctx, PAGE_PAD + 30, y + 48, '已勾選導入項目明細')

  if (calc.selectedItems.length === 0) {
    ctx.fillStyle = '#64748B'
    ctx.font = `400 25px ${FONT_STACK}`
    ctx.fillText('尚未勾選導入項目', PAGE_PAD + 30, y + 106)
  } else {
    let itemY = y + 82
    calc.selectedItems.forEach((item) => {
      const setup = getItemSetupFee(item)
      const hasSetup = item.def.category === 'SYSTEM' && setup > 0
      const rowH = hasSetup ? 128 : 98

      drawRoundedRect(ctx, PAGE_PAD + 26, itemY, contentWidth - 52, rowH, 14)
      ctx.fillStyle = '#F8FAFC'
      ctx.fill()

      ctx.fillStyle = '#0F172A'
      ctx.font = `700 27px ${FONT_STACK}`
      ctx.textAlign = 'left'
      ctx.fillText(`${item.def.number}、${item.def.title}`, PAGE_PAD + 44, itemY + 38)

      const y1Total = getItemTotalForYear(item, 1)
      ctx.fillStyle = '#005B82'
      ctx.font = `700 26px ${FONT_STACK}`
      ctx.textAlign = 'right'
      ctx.fillText(`第1年 ${formatCurrency(y1Total)}`, CARD_WIDTH - PAGE_PAD - 44, itemY + 38)
      ctx.textAlign = 'left'

      const unit = parseDigits(item.amountText)
      const annual = getItemAnnualFee(item)
      const feeDesc =
        item.billingCycle === 'MONTHLY'
          ? `月繳 ${formatCurrency(unit)} × 12個月 = ${formatCurrency(annual)} / 年`
          : `年繳 ${formatCurrency(annual)} / 年`
      ctx.fillStyle = '#475569'
      ctx.font = `400 23px ${FONT_STACK}`
      ctx.fillText(feeDesc, PAGE_PAD + 44, itemY + 74)

      if (hasSetup) {
        ctx.fillStyle = '#0E7490'
        ctx.font = `700 23px ${FONT_STACK}`
        ctx.fillText(
          `＋ 第一年一次性建置費：${formatCurrency(setup)}（可併入補助）`,
          PAGE_PAD + 44,
          itemY + 108,
        )
      }

      itemY += rowH + 14
    })
  }

  y += itemCardH + 24

  // 6. Dynamic Checklist
  if (wrappedChecklist.length > 0) {
    drawWhiteCard(ctx, PAGE_PAD, y, contentWidth, checklistH)
    drawSectionHeader(ctx, PAGE_PAD + 30, y + 48, '應備核銷文件提醒')
    let cy = y + 92
    ctx.fillStyle = '#334155'
    ctx.font = `400 24px ${FONT_STACK}`
    wrappedChecklist.forEach((lines) => {
      lines.forEach((line) => {
        ctx.fillText(line, PAGE_PAD + 32, cy)
        cy += 34
      })
      cy += 14
    })
    y += checklistH + 24
  }

  // 7. LINE QR Code Contact Card
  drawRoundedRect(ctx, PAGE_PAD, y, contentWidth, lineCardH, 20)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()
  ctx.strokeStyle = '#06C755'
  ctx.lineWidth = 3
  ctx.stroke()

  drawRoundedRect(ctx, PAGE_PAD, y, 14, lineCardH, 8)
  ctx.fillStyle = '#06C755'
  ctx.fill()

  const qrSize = 230
  const qrX = CARD_WIDTH - PAGE_PAD - 34 - qrSize
  const qrY = y + (lineCardH - qrSize) / 2
  if (qrImg) {
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize)
  }

  const textLeft = PAGE_PAD + 42
  ctx.fillStyle = '#058C3B'
  ctx.font = `800 34px ${FONT_STACK}`
  ctx.fillText('掃描加入業務顧問LINE', textLeft, y + 84)

  ctx.fillStyle = '#334155'
  ctx.font = `400 25px ${FONT_STACK}`
  ctx.fillText('系統效能評估', textLeft, y + 132)
  ctx.fillText('申請補助輔導', textLeft, y + 170)
  ctx.fillText('試算補助金額', textLeft, y + 208)

  let extraY = y + 254
  if (lineContact.lineId.trim()) {
    ctx.fillStyle = '#0F172A'
    ctx.font = `700 26px ${FONT_STACK}`
    ctx.fillText(`LINE ID：${lineContact.lineId.trim()}`, textLeft, extraY)
    extraY += 34
  }
  if (lineContact.lineUrl.trim()) {
    ctx.fillStyle = '#005B82'
    ctx.font = `400 21px ${FONT_STACK}`
    ctx.fillText(lineContact.lineUrl.trim().slice(0, 38), textLeft, extraY)
  }

  y += lineCardH

  // 8. Footer
  ctx.fillStyle = '#64748B'
  ctx.font = `400 20px ${FONT_STACK}`
  ctx.textAlign = 'center'
  ctx.fillText(
    '※ 依公文規定以未稅金額（含稅 ÷ 1.05）計算補助；實際核定依主管機關公告為準（不得使用大陸廠牌）',
    CARD_WIDTH / 2,
    y + 44,
  )

  return canvas.toDataURL('image/png')
}

export function dataUrlToFile(dataUrl: string, fileName: string): File {
  const [header, base64] = dataUrl.split(',')
  const mime = header.match(/:(.*?);/)?.[1] || 'image/png'
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new File([bytes], fileName, { type: mime })
}
