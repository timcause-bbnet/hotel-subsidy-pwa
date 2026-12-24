import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react'
import {
  BillingCycle,
  BusinessInfo,
  HOTEL_TYPES,
  HotelTypeId,
  LineContactInfo,
  SUBSIDY_ITEMS,
  SubsidyItemInput,
  buildEmailSubject,
  buildSummaryText,
  calculateSubsidy,
  formatCurrency,
  formatWan,
  getItemAnnualFee,
  getItemSetupFee,
  getItemTotalForYear,
  parseDigits,
} from './types/subsidy'
import { dataUrlToFile, renderConfirmationCardDataUrl } from './utils/confirmationCard'

const LINE_STORAGE_KEY = 'hotel_subsidy_pwa_line_v1'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function createInitialItems(): SubsidyItemInput[] {
  return SUBSIDY_ITEMS.map((def) => ({
    def,
    selected: false,
    billingCycle: 'YEARLY',
    amountText: '',
    setupFeeText: '',
  }))
}

function loadLineContact(): LineContactInfo {
  try {
    const raw = localStorage.getItem(LINE_STORAGE_KEY)
    if (!raw) return { lineId: '', lineUrl: '', customQrDataUrl: null }
    const parsed = JSON.parse(raw) as Partial<LineContactInfo>
    return {
      lineId: parsed.lineId ?? '',
      lineUrl: parsed.lineUrl ?? '',
      customQrDataUrl: parsed.customQrDataUrl ?? null,
    }
  } catch {
    return { lineId: '', lineUrl: '', customQrDataUrl: null }
  }
}

export default function App() {
  const [businessInfo, setBusinessInfo] = useState<BusinessInfo>({
    hotelName: '',
    contactName: '',
    contactPhone: '',
    roomCountText: '',
    contactEmail: '',
  })
  const [hotelTypeId, setHotelTypeId] = useState<HotelTypeId>('LARGE_HOTEL')
  const [isNonChinaBrand, setIsNonChinaBrand] = useState(true)
  const [items, setItems] = useState<SubsidyItemInput[]>(createInitialItems)
  const [lineContact, setLineContact] = useState<LineContactInfo>(loadLineContact)

  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null)
  const [showQrModal, setShowQrModal] = useState(false)
  const [showEditLine, setShowEditLine] = useState(false)
  const [editLineId, setEditLineId] = useState('')
  const [editLineUrl, setEditLineUrl] = useState('')
  const [toast, setToast] = useState<string | null>(null)

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [isIosSafariTip, setIsIosSafariTip] = useState(false)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const brochureBlobRef = useRef<Blob | null>(null)

  useEffect(() => {
    fetch('./brochure-page2.png')
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (blob) brochureBlobRef.current = blob
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(LINE_STORAGE_KEY, JSON.stringify(lineContact))
    } catch {
      // Ignore storage quota errors
    }
  }, [lineContact])

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent)
    if (isIos && !isStandalone) {
      setIsIosSafariTip(true)
    }

    const handler = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const calc = useMemo(
    () => calculateSubsidy(hotelTypeId, isNonChinaBrand, items),
    [hotelTypeId, isNonChinaBrand, items],
  )

  const effectiveQrSrc = lineContact.customQrDataUrl || './default-line-qr.png'

  function showToast(message: string) {
    setToast(message)
    window.setTimeout(() => setToast((prev) => (prev === message ? null : prev)), 2600)
  }

  function handleRoomCountChange(raw: string) {
    const digits = raw.replace(/\D/g, '').slice(0, 5)
    setBusinessInfo((prev) => ({ ...prev, roomCountText: digits }))
    if (hotelTypeId !== 'HOMESTAY' && digits) {
      const count = Number(digits)
      setHotelTypeId(count >= 60 ? 'LARGE_HOTEL' : 'SMALL_HOTEL')
    }
  }

  function updateItem(id: string, updater: (item: SubsidyItemInput) => SubsidyItemInput) {
    setItems((prev) => prev.map((item) => (item.def.id === id ? updater(item) : item)))
  }

  function handleReset() {
    setBusinessInfo({
      hotelName: '',
      contactName: '',
      contactPhone: '',
      roomCountText: '',
      contactEmail: '',
    })
    setHotelTypeId('LARGE_HOTEL')
    setIsNonChinaBrand(true)
    setItems(createInitialItems())
    showToast('已清除試算資料（LINE QR Code 已保留）')
  }

  function handleQrUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLineContact((prev) => ({ ...prev, customQrDataUrl: reader.result as string }))
        showToast('已更換 LINE QR Code')
      }
    }
    reader.readAsDataURL(file)
  }

  async function handlePreviewCard() {
    const dataUrl = await renderConfirmationCardDataUrl(businessInfo, lineContact, isNonChinaBrand, calc)
    setPreviewDataUrl(dataUrl)
  }

  function downloadDataUrl(url: string, fileName: string) {
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  async function fetchBrochureFile(): Promise<File | null> {
    if (brochureBlobRef.current) {
      return new File([brochureBlobRef.current], '森福德旅宿e管家介紹.png', { type: 'image/png' })
    }
    try {
      const res = await fetch('./brochure-page2.png')
      if (!res.ok) return null
      const blob = await res.blob()
      brochureBlobRef.current = blob
      return new File([blob], '森福德旅宿e管家介紹.png', { type: 'image/png' })
    } catch {
      return null
    }
  }

  async function downloadBothCards(dataUrl: string, hotel: string) {
    downloadDataUrl(dataUrl, `${hotel}_森福德旅宿e管家補助試算.png`)
    window.setTimeout(() => {
      downloadDataUrl('./brochure-page2.png', '森福德旅宿e管家介紹.png')
    }, 350)
  }

  async function buildReportFiles(): Promise<{ dataUrl: string; hotel: string; files: File[] }> {
    const dataUrl =
      previewDataUrl ?? (await renderConfirmationCardDataUrl(businessInfo, lineContact, isNonChinaBrand, calc))
    const hotel = businessInfo.hotelName.trim() || '旅宿業者'
    const cardFile = dataUrlToFile(dataUrl, `${hotel}_森福德旅宿e管家補助試算.png`)
    const brochureFile = await fetchBrochureFile()
    const files = brochureFile ? [cardFile, brochureFile] : [cardFile]
    return { dataUrl, hotel, files }
  }

  async function handleDownloadCard() {
    const { dataUrl, hotel } = await buildReportFiles()
    await downloadBothCards(dataUrl, hotel)
    showToast('已下載 2 張確認信圖片')
  }

  async function handleShareCard() {
    const { dataUrl, hotel, files } = await buildReportFiles()
    const summary = buildSummaryText(businessInfo, lineContact, isNonChinaBrand, calc)

    if (navigator.canShare && navigator.canShare({ files })) {
      try {
        await navigator.share({
          title: buildEmailSubject(businessInfo),
          text: summary,
          files,
        })
        return
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return
      }
    }
    await downloadBothCards(dataUrl, hotel)
    showToast('此瀏覽器不支援直接夾帶多圖，已下載 2 張圖片供手動附檔')
  }

  async function handleSendEmail() {
    const { dataUrl, hotel, files } = await buildReportFiles()
    const subject = buildEmailSubject(businessInfo)
    const body = buildSummaryText(businessInfo, lineContact, isNonChinaBrand, calc)
    const email = businessInfo.contactEmail.trim()

    // Mobile browsers: use native Web Share with files so Gmail / Apple Mail receives both images directly
    if (navigator.canShare && navigator.canShare({ files })) {
      if (email && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(email).catch(() => {})
      }
      try {
        await navigator.share({
          title: subject,
          text: body,
          files,
        })
        return
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return
      }
    }

    // Desktop fallback: mailto does not support attachments, so download both PNGs and open mail client
    await downloadBothCards(dataUrl, hotel)
    const to = encodeURIComponent(email)
    const mailto = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    window.location.href = mailto
    showToast('電腦瀏覽器無法自動夾檔，已下載 2 張圖片請拖曳至郵件附檔')
  }

  async function handleCopySummary() {
    const text = buildSummaryText(businessInfo, lineContact, isNonChinaBrand, calc)
    try {
      await navigator.clipboard.writeText(text)
      showToast('已複製三年試算摘要')
    } catch {
      showToast('瀏覽器不允許自動複製，請改用預覽確認信')
    }
  }

  async function handleInstallPwa() {
    if (!deferredPrompt) return
    await deferredPrompt.prompt()
    await deferredPrompt.userChoice
    setDeferredPrompt(null)
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <h1>旅宿智慧化補助試算</h1>
          <p>B、導入智慧化設備或系統（116–118年）</p>
        </div>
        <button type="button" className="topbar-reset" onClick={handleReset}>
          重設
        </button>
      </header>

      <main className="container">
        {deferredPrompt && (
          <div className="install-banner">
            <div>
              <strong>安裝到手機桌面</strong>
              像原生 APP 一樣全螢幕快速開啟使用
            </div>
            <button type="button" className="btn btn-primary" onClick={handleInstallPwa}>
              一鍵安裝
            </button>
          </div>
        )}

        {isIosSafariTip && (
          <div className="install-banner">
            <div>
              <strong>iPhone 安裝為 APP</strong>
              點 Safari 下方「分享」按鈕 → 選擇「加入主畫面」即可像 APP 使用
            </div>
            <button type="button" className="topbar-reset" style={{ color: '#0c4a6e' }} onClick={() => setIsIosSafariTip(false)}>
              知道了
            </button>
          </div>
        )}

        {/* Three-Year Hero Summary */}
        <section className={`hero-card${isNonChinaBrand ? '' : ' danger'}`}>
          <div className="hero-head">
            <span style={{ fontSize: 14, fontWeight: 700 }}>
              {businessInfo.hotelName.trim() ? `${businessInfo.hotelName.trim()}｜三年試算` : '三年合計可申請補助'}
            </span>
            <span className="hero-pill">單次上限 {formatWan(calc.hotelType.maxSubsidy)}</span>
          </div>

          <div className="hero-metrics">
            <div>
              <div className="hero-label">三年合計補助（依未稅試算）</div>
              <div className="hero-gold">{formatCurrency(calc.threeYearTotalSubsidy)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="hero-label">補助後平均每月成本</div>
              <div className="hero-mint">{formatCurrency(calc.avgMonthlyNetCost)} / 月</div>
            </div>
          </div>

          {!isNonChinaBrand && (
            <div className="hero-warn">
              依補助規定「不得使用大陸廠牌」，請改用非大陸廠牌設備／系統方可申請補助。
            </div>
          )}

          <div className="hero-years">
            {calc.yearBreakdowns.map((yb) => (
              <div key={yb.round.index} className="hero-year-pill">
                <div className="yr">
                  {yb.round.yearLabel} {yb.round.ratePercent}%
                </div>
                <div className="val">{formatCurrency(yb.subsidy)}</div>
                {yb.isCapped && <div className="cap">達上限</div>}
              </div>
            ))}
          </div>

          <hr className="hero-divider" />

          <div className="hero-submetrics">
            <div>
              <div className="hero-label">三年合計花費（含稅）</div>
              <div className="val">{formatCurrency(calc.threeYearTotalCost)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="hero-label">三年實付淨成本</div>
              <div className="val">{formatCurrency(calc.threeYearNetCost)}</div>
            </div>
          </div>

          <div className="hero-actions">
            <button type="button" className="hero-btn-ghost" onClick={handlePreviewCard}>
              預覽確認信
            </button>
            <button type="button" className="hero-btn-white" onClick={handleSendEmail}>
              Email 寄出
            </button>
          </div>
        </section>

        {/* Step 1: Business Info */}
        <section className="card">
          <div className="card-header">
            <span className="step-badge">步驟 1</span>
            <h2 className="card-title">業者基本資訊</h2>
          </div>

          <div className="field">
            <label htmlFor="hotelName">旅宿名稱</label>
            <div className="input-wrap">
              <input
                id="hotelName"
                type="text"
                value={businessInfo.hotelName}
                onChange={(e) => setBusinessInfo((p) => ({ ...p, hotelName: e.target.value }))}
              />
            </div>
          </div>

          <div className="field-grid-2">
            <div className="field">
              <label htmlFor="contactName">聯絡人</label>
              <div className="input-wrap">
                <input
                  id="contactName"
                  type="text"
                  value={businessInfo.contactName}
                  onChange={(e) => setBusinessInfo((p) => ({ ...p, contactName: e.target.value }))}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="roomCount">旅館房間間數</label>
              <div className="input-wrap">
                <input
                  id="roomCount"
                  type="text"
                  inputMode="numeric"
                  value={businessInfo.roomCountText}
                  onChange={(e) => handleRoomCountChange(e.target.value)}
                />
                <span className="input-suffix">間</span>
              </div>
            </div>
          </div>

          <div className="field">
            <label htmlFor="contactPhone">連絡電話</label>
            <div className="input-wrap">
              <input
                id="contactPhone"
                type="tel"
                value={businessInfo.contactPhone}
                onChange={(e) => setBusinessInfo((p) => ({ ...p, contactPhone: e.target.value }))}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="contactEmail">業者 Email（寄送確認信用）</label>
            <div className="input-wrap">
              <input
                id="contactEmail"
                type="email"
                value={businessInfo.contactEmail}
                onChange={(e) => setBusinessInfo((p) => ({ ...p, contactEmail: e.target.value }))}
              />
            </div>
          </div>
        </section>

        {/* Step 2: Hotel Type */}
        <section className="card">
          <div className="card-header">
            <span className="step-badge">步驟 2</span>
            <h2 className="card-title">選擇旅宿業別與房間規模</h2>
          </div>
          <p className="card-subtitle">適用對象：旅宿業（含民宿）；116–118年每年限申請 1 次，最高 3 次</p>

          {HOTEL_TYPES.map((type) => {
            const selected = hotelTypeId === type.id
            return (
              <label key={type.id} className={`radio-card${selected ? ' selected' : ''}`}>
                <input
                  type="radio"
                  name="hotelType"
                  checked={selected}
                  onChange={() => setHotelTypeId(type.id)}
                />
                <div>
                  <div className="radio-title">{type.label}</div>
                  <div className="radio-sub">{type.subtitle}</div>
                </div>
              </label>
            )
          })}
        </section>

        {/* Step 3: Items & Fees */}
        <section className="card">
          <div className="card-header">
            <span className="step-badge">步驟 3</span>
            <h2 className="card-title">勾選導入項目與費用（月繳／年繳）</h2>
          </div>
          <p className="card-subtitle">未勾選項目不顯示於確認信；第 9、10 項含第一年一次性建置費補助</p>

          <div className={`brand-box ${isNonChinaBrand ? 'ok' : 'bad'}`}>
            <div>
              <div className="brand-title">資格檢核：不得使用大陸廠牌</div>
              <div className="brand-sub">
                {isNonChinaBrand ? '已確認皆為非大陸廠牌' : '含大陸廠牌將無法請領補助'}
              </div>
            </div>
            <input
              type="checkbox"
              className="switch-toggle"
              checked={isNonChinaBrand}
              onChange={(e) => setIsNonChinaBrand(e.target.checked)}
            />
          </div>

          {(['EQUIPMENT', 'SYSTEM'] as const).map((cat) => (
            <div key={cat} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="category-title">
                {cat === 'EQUIPMENT' ? '智慧化設備（6～8項）' : '智慧化系統（9～10項）'}
              </div>
              {items
                .filter((i) => i.def.category === cat)
                .map((item) => {
                  const isSystem = item.def.category === 'SYSTEM'
                  const unit = parseDigits(item.amountText)
                  const annual = getItemAnnualFee(item)
                  const setup = getItemSetupFee(item)
                  const y1 = getItemTotalForYear(item, 1)
                  const y2 = getItemTotalForYear(item, 2)

                  return (
                    <div key={item.def.id} className={`item-card${item.selected ? ' selected' : ''}`}>
                      <label className="item-check-row">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={(e) =>
                            updateItem(item.def.id, (cur) => ({ ...cur, selected: e.target.checked }))
                          }
                        />
                        <span>
                          {item.def.number}、{item.def.title}
                        </span>
                      </label>

                      {item.selected && (
                        <>
                          <div className="segmented">
                            {(['MONTHLY', 'YEARLY'] as BillingCycle[]).map((cycle) => (
                              <button
                                key={cycle}
                                type="button"
                                className={item.billingCycle === cycle ? 'active' : ''}
                                onClick={() =>
                                  updateItem(item.def.id, (cur) => ({ ...cur, billingCycle: cycle }))
                                }
                              >
                                {cycle === 'MONTHLY' ? '月繳' : '年繳'}
                              </button>
                            ))}
                          </div>

                          <div className="field">
                            <label>
                              {item.billingCycle === 'MONTHLY'
                                ? '月繳金額（含稅，元 / 月）'
                                : '年繳金額（含稅，元 / 年）'}
                            </label>
                            <div className="input-wrap">
                              <span className="input-prefix">NT$</span>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={item.amountText}
                                onChange={(e) => {
                                  const digits = e.target.value.replace(/\D/g, '').slice(0, 9)
                                  updateItem(item.def.id, (cur) => ({
                                    ...cur,
                                    selected: true,
                                    amountText: digits,
                                  }))
                                }}
                              />
                            </div>
                          </div>

                          {isSystem && (
                            <div className="field">
                              <label>第一年一次性建置費（含稅，可併入第一年補助）</label>
                              <div className="input-wrap">
                                <span className="input-prefix">NT$</span>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={item.setupFeeText}
                                  onChange={(e) => {
                                    const digits = e.target.value.replace(/\D/g, '').slice(0, 9)
                                    updateItem(item.def.id, (cur) => ({
                                      ...cur,
                                      selected: true,
                                      setupFeeText: digits,
                                    }))
                                  }}
                                />
                              </div>
                            </div>
                          )}

                          <div className="subtotal-box">
                            <div className="subtotal-row">
                              <span>第 1 年計入費用</span>
                              <strong>{formatCurrency(y1)}</strong>
                            </div>
                            {isSystem && setup > 0 && (
                              <div className="subtotal-row">
                                <span>第 2、3 年每年費用</span>
                                <span>{formatCurrency(y2)}</span>
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  )
                })}
            </div>
          ))}
        </section>

        {/* Three-Year Detail Card */}
        <section className="card">
          <div className="card-header">
            <span className="step-badge">三年明細</span>
            <h2 className="card-title">第一年～第三年補助與月均成本</h2>
          </div>
          <p className="card-subtitle">輸入含稅金額，自動 ÷ 1.05 換算未稅金額再乘 60% / 50% / 40%</p>

          {calc.yearBreakdowns.map((yb) => (
            <div key={yb.round.index} className="year-detail-box">
              <div className="year-detail-head">
                <span>
                  {yb.round.yearLabel}（{yb.round.rocYear}・未稅×{yb.round.ratePercent}%）
                </span>
                {yb.isCapped && <span className="cap-tag">已達上限 {formatWan(calc.hotelType.maxSubsidy)}</span>}
              </div>
              <div className="year-detail-grid">
                <div>
                  <div className="mini-label">年度花費（含稅）</div>
                  <div className="mini-val">{formatCurrency(yb.cost)}</div>
                  <div className="mini-label">未稅 {formatCurrency(yb.preTaxCost)}</div>
                </div>
                <div>
                  <div className="mini-label">可申請補助</div>
                  <div className="mini-val primary">{formatCurrency(yb.subsidy)}</div>
                </div>
                <div>
                  <div className="mini-label">業者自付</div>
                  <div className="mini-val">{formatCurrency(yb.netCost)}</div>
                </div>
              </div>
            </div>
          ))}

          <div className="total-summary-box">
            <div className="summary-row">
              <span>三年合計總花費（含稅）</span>
              <strong>{formatCurrency(calc.threeYearTotalCost)}</strong>
            </div>
            <div className="summary-row">
              <span style={{ color: 'var(--muted)', fontSize: 13 }}>三年合計未稅金額（÷1.05）</span>
              <span style={{ color: 'var(--muted)', fontSize: 13 }}>{formatCurrency(calc.threeYearPreTaxCost)}</span>
            </div>
            <div className="summary-row">
              <span>三年合計可補助（依未稅試算）</span>
              <strong style={{ color: 'var(--primary)' }}>{formatCurrency(calc.threeYearTotalSubsidy)}</strong>
            </div>
            <div className="summary-row">
              <span>三年實付淨成本</span>
              <strong>{formatCurrency(calc.threeYearNetCost)}</strong>
            </div>
            <hr style={{ border: 0, borderTop: '1px solid rgba(0,80,110,0.2)', margin: '4px 0' }} />
            <div className="summary-row">
              <div>
                <strong>平均每個月成本（補助後）</strong>
                <div className="mini-label">36 個月攤提（補助前 {formatCurrency(calc.avgMonthlyGrossCost)}/月）</div>
              </div>
              <span className="summary-avg">{formatCurrency(calc.avgMonthlyNetCost)} / 月</span>
            </div>
          </div>
        </section>

        {/* Checklist */}
        <section className="card">
          <div className="card-header">
            <span className="step-badge">核銷須知</span>
            <h2 className="card-title">應備文件與檢核重點</h2>
          </div>

          {!calc.hasSelectedEquipment && !calc.hasSelectedSystem && (
            <p className="card-subtitle" style={{ marginTop: 0 }}>
              勾選上方項目後，將自動顯示對應的必備核銷文件。
            </p>
          )}

          {calc.hasSelectedEquipment && (
            <div className="checklist-box">
              <h4>智慧化設備（6～8項：自助櫃台 / AI虛擬管家 / 機器人）</h4>
              <ol>
                <li>應檢附「廠牌切結書」、「產品規格說明書」（或原廠型錄／購置證明文件）。</li>
                <li>支出憑證須為申請當年度開立。</li>
                <li>須符合「應有功能一覽表」涵蓋項目（附件 1-1、1-3）。</li>
                <li>嚴格禁止使用大陸廠牌。</li>
              </ol>
            </div>
          )}

          {calc.hasSelectedSystem && (
            <div className="checklist-box">
              <h4>智慧化系統（9～10項：行銷整合 / ERP・PMS旅宿系統）</h4>
              <ol>
                <li>應檢附「合約書影本」及「使用紀錄（至少 3 個月以上）」。</li>
                <li>
                  使用紀錄可擇一提供：系統後台使用者登入紀錄、訂單新增/修改筆數、開立電子發票筆數、通路房態紀錄等（須含旅宿名稱及起訖日期或時間）。
                </li>
                <li>支出憑證原則為申請當年度開立；如因須使用一定期間，得放寬至次年度開立之發票。</li>
                <li>使用之系統須為觀光署公告核定廠商（核定名單如附件 1-2）。</li>
              </ol>
            </div>
          )}
        </section>

        {/* LINE QR Code */}
        <section className="card">
          <div className="card-header">
            <span className="step-badge" style={{ background: '#06c755' }}>
              LINE QR Code
            </span>
            <h2 className="card-title">我的 LINE 聯繫與 QR Code</h2>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleQrUpload}
          />

          <div className="qr-preview-box" onClick={() => setShowQrModal(true)}>
            <img src={effectiveQrSrc} alt="我的 LINE QR Code" />
            <span className="qr-caption">點擊放大 QR Code 掃描</span>
          </div>

          {(lineContact.lineId || lineContact.lineUrl) && (
            <div className="subtotal-box">
              {lineContact.lineId && <div>LINE ID：{lineContact.lineId}</div>}
              {lineContact.lineUrl && (
                <div>
                  加好友連結：
                  <a href={lineContact.lineUrl} target="_blank" rel="noreferrer">
                    {lineContact.lineUrl}
                  </a>
                </div>
              )}
            </div>
          )}

          <div className="btn-row">
            <button type="button" className="btn btn-line" onClick={() => fileInputRef.current?.click()}>
              更換 QR Code
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setEditLineId(lineContact.lineId)
                setEditLineUrl(lineContact.lineUrl)
                setShowEditLine(true)
              }}
            >
              編輯 LINE 資訊
            </button>
          </div>

          {lineContact.customQrDataUrl && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setLineContact((p) => ({ ...p, customQrDataUrl: null }))
                showToast('已還原預設 LINE QR Code')
              }}
            >
              還原預設 QR Code
            </button>
          )}
        </section>

        {/* Action Buttons */}
        <section className="btn-stack">
          <button type="button" className="btn btn-primary" onClick={handlePreviewCard}>
            預覽確認信
          </button>
          <div className="btn-row">
            <button type="button" className="btn btn-primary" onClick={handleSendEmail}>
              Email 寄送確認信
            </button>
            <button type="button" className="btn btn-outline" onClick={handleShareCard}>
              分享確認信圖卡
            </button>
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn-outline" onClick={handleDownloadCard}>
              下載確認信圖卡
            </button>
            <button type="button" className="btn btn-outline" onClick={handleCopySummary}>
              複製文字摘要
            </button>
          </div>
        </section>
      </main>

      {/* Confirmation Card Preview Modal */}
      {previewDataUrl && (
        <div className="modal-backdrop" onClick={() => setPreviewDataUrl(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span>確認信預覽</span>
              <button type="button" className="modal-close" onClick={() => setPreviewDataUrl(null)}>
                關閉
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <img src={previewDataUrl} alt="森福德旅宿e管家補助試算" />
              <img src="./brochure-page2.png" alt="森福德旅宿e管家簡介" />
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-primary" onClick={handleSendEmail}>
                Email 寄出
              </button>
              <button type="button" className="btn btn-outline" onClick={handleShareCard}>
                分享 / 下載圖片
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen QR Code Modal */}
      {showQrModal && (
        <div className="modal-backdrop" onClick={() => setShowQrModal(false)}>
          <div className="modal-panel" style={{ maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header" style={{ background: '#06c755' }}>
              <span>掃描加入我的 LINE</span>
              <button type="button" className="modal-close" onClick={() => setShowQrModal(false)}>
                關閉
              </button>
            </div>
            <div className="modal-body" style={{ background: '#fff', textAlign: 'center', padding: 20 }}>
              <img src={effectiveQrSrc} alt="LINE QR Code" style={{ maxWidth: 280, margin: '0 auto' }} />
              {lineContact.lineId && (
                <p style={{ fontWeight: 700, marginTop: 12 }}>LINE ID：{lineContact.lineId}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit LINE Info Modal */}
      {showEditLine && (
        <div className="modal-backdrop" onClick={() => setShowEditLine(false)}>
          <div className="modal-panel" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span>編輯 LINE 聯絡資訊</span>
              <button type="button" className="modal-close" onClick={() => setShowEditLine(false)}>
                關閉
              </button>
            </div>
            <div className="modal-body" style={{ background: '#fff', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field">
                <label>LINE ID（選填，將顯示於確認信）</label>
                <div className="input-wrap">
                  <input
                    type="text"
                    placeholder="例如：@yourlineid"
                    value={editLineId}
                    onChange={(e) => setEditLineId(e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label>LINE 加入好友連結（選填）</label>
                <div className="input-wrap">
                  <input
                    type="url"
                    placeholder="https://line.me/ti/p/..."
                    value={editLineUrl}
                    onChange={(e) => setEditLineUrl(e.target.value)}
                  />
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-outline" onClick={() => setShowEditLine(false)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setLineContact((p) => ({
                    ...p,
                    lineId: editLineId.trim(),
                    lineUrl: editLineUrl.trim(),
                  }))
                  setShowEditLine(false)
                  showToast('已儲存 LINE 聯絡資訊')
                }}
              >
                儲存
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
