# 旅宿智慧化補助試算（React PWA）

116–118 年旅宿業導入智慧化設備或系統三年補助試算 PWA，支援 iOS、Android 與電腦瀏覽器，並可加入手機主畫面全螢幕使用。

## 開發與建置

```bash
npm install
npm run dev
npm run build
npm run preview
```

## GitHub Pages 自動部署

1. 將本資料夾推送至 GitHub Repository 的 `main` 分支：
   ```bash
   git init
   git add .
   git commit -m "init hotel subsidy pwa"
   git branch -M main
   git remote add origin <你的 GitHub Repository URL>
   git push -u origin main
   ```
2. 前往 GitHub Repository 的 **Settings → Pages → Build and deployment → Source**，選擇 **GitHub Actions**。
3. 推送後 `.github/workflows/deploy.yml` 會自動執行建置並部署上線。

## 手機安裝（加入主畫面）

- **iPhone（Safari）**：開啟部署網址 → 點底部「分享」→「加入主畫面」。
- **Android（Chrome）**：開啟部署網址 → 點擊上方「一鍵安裝」或瀏覽器選單「安裝應用程式」。
