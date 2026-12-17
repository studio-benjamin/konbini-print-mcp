# コンビニ印刷MCP・CLI | Konbini Print

「このPDFをファミマでA4白黒印刷したい」をAIから。コンビニを選び、各社の公式サイトで印刷用番号を受け取るための、Studio Benjamin製の非公式ツールです。対応サービスでは期限・公式QRも取得できます。店頭の印刷・支払いは利用者が行います。

通常はクライアントのブラウザで登録します。**シャープ系4チェーンのPDFのみ、試験的なヘッドレス登録**も利用できます。どちらも提供元の正規画面を使い、非公開API・認証の回避・一括登録・店頭決済は行いません。

| 対応チェーン | 提供元 | 店頭で使うもの |
| --- | --- | --- |
| セブン-イレブン | かんたんnetprint | 予約番号＋公式QR |
| ファミマ・ローソン・ミニストップ・ポプラ | シャープ | ユーザー番号＋公式QR。店舗側の読取り機種により番号入力 |
| デイリーヤマザキ・セイコーマート | 京セラ | プリントコード。公式の店頭用QRは未確認 |

個別店舗の対応は提供元の店舗情報を確認してください。シャープのPDF登録・発券・QR保存を実サービスで確認済み。富士フイルムBIと京セラは公式手順を掲載しており、実サービスでの登録は未検証。マルチコピー機での実機スキャンは未検証です。

## まずは送信せずに試す

Node.js 20以上で、リポジトリをクローンせず、GitHubの公開版を試せます。以下は店舗の案内だけで、文書のアップロードは行いません。

```sh
npm exec --yes --package=https://codeload.github.com/studio-benjamin/konbini-print-mcp/tar.gz/refs/tags/v0.3.0 -- konbini-print plan --store ファミマ --paper A4 --color mono
```

初めて発券するなら、以下のプロンプトで、手元のブラウザで確認しながら進めるのが簡単です。

> このPDFをローソンでA4白黒印刷できるようにして。店頭で使う番号と、公式QRがあればください。

## MCP・Agent Skillのセットアップ

Node.js 20 以上と、ファイル選択が可能なブラウザ連携を使います。

```sh
git clone https://github.com/studio-benjamin/konbini-print-mcp.git
cd konbini-print-mcp
npm ci
npm test
codex mcp add konbini-print -- node "$PWD/server.mjs"
npx skills add studio-benjamin/konbini-print-mcp --skill konbini-print
```

または MCP クライアントの stdio 設定で `command: "node"`、`args: ["/絶対パス/server.mjs"]`。Skillのみでも[対応表](konbini-print/providers.md)とブラウザ機能で使用できます。

## 使い方

> このPDFをファミマでA4白黒印刷できるようにして。番号と公式QRをください。

MCP: `list_convenience_stores` → `plan_print_registration` → **クライアントのブラウザで登録** → `format_print_receipt`（任意）。最後のツールは画面から読んだ値のみを包み、発券のネット検証やQR生成は行いません。番号の利用可否やQRの公式性は提供元画面を根拠にしてください。予約番号・有効なQR・文書は公開リポジトリ、ログ、共有チャンネルに入れません。個人情報を含む文書は、外部登録前に確認してください。

## ヘッドレス発券（試験機能）

ファミマ・ローソン・ミニストップ・ポプラのみ。PDF 1件（10 MB以下）をシャープへ送信します。セブンと京セラ系は従来の画面操作を使います。用紙はA4が初期値。色は登録画面で指定できた場合だけ設定し、できなければ店頭で選びます。

シャープの[利用規約](https://networkprint.ne.jp/Lite/terms.html)と[個人情報の取り扱い](https://smj.jp.sharp/bs/contact/networkprint/)を確認し、アップロードするファイルと送信先に同意してから実行してください。保存された画像の形式とパスは `qrMimeType` と `qrFile` で確認できます。提供元の保存機能が画像を返さない場合は、公式画面に表示されたQR画像そのものを取得します。

```sh
npx playwright install chromium
node cli.mjs issue --headless --store ファミマ --file /absolute/print.pdf \
  --confirm-upload --accept-terms --paper A4 --qr-out /absolute/receipt.png --json
```

MCPでは、専用フォルダを環境変数 `KONBINI_PRINT_UPLOAD_ROOT` に設定し、その中に利用者が承認したPDFだけを置いてください。`register_print_headless` に `chain`、絶対パスの `file`、`confirmUpload: true`、`acceptTerms: true`（任意で `paperSize`、`colorMode`）を渡すと、表示された番号・期限と、取得できた公式QR画像を返します。期限が画面から特定できなければ未確認と返します。QRの保存に失敗しても、発券済みの番号は返します。

ヘッドレスは一時ブラウザで動くため、終了後に同じ画面から登録ファイルを管理・削除できません。削除が必要な文書は通常のブラウザを使用してください。本機能はローカルの模擬画面向けテストを含みますが、Macでシャープ本番の無記名A4 PDFを使い、印刷可能表示・番号・期限・提供元のQR画像取得まで確認しました。QR画像内のコードは画像検証ツールで読み取れましたが、店頭の実機スキャンは未確認です。登録結果が不明な場合に自動再送はしません。

## CLI

```sh
node cli.mjs stores
node cli.mjs plan --store ファミマ --paper A4 --color mono --json
node cli.mjs mcp-config
node cli.mjs receipt --json < receipt.json
```

`plan` はURL、提供元、希望の用紙・色を返し、アップロードしません。用紙・色は登録画面に選択肢がある場合だけ設定します。`receipt.json` の例（テスト値）:

```json
{"chain":"ファミマ","code":"TEST123456","expiresAtJst":null,"readiness":"processing","qrUnavailableReason":"変換中"}
```

登録画面で取得済みのQRを指定する場合だけ `--qr-file` を付け、`qrUnavailableReason` は省きます。CLIのJSONにはQR画像の本体を含めません。MCPは提供元の画像が渡された場合に、画像を別のレスポンスとして返せます。番号・QRを含む結果は個人の端末内で扱い、リポジトリにコミットしないでください。

## サポート

[変更履歴](https://github.com/studio-benjamin/konbini-print-mcp/releases)・[不具合を報告](https://github.com/studio-benjamin/konbini-print-mcp/issues/new)。不具合報告には、店舗名・OS・Node.jsのバージョン・止まった段階を書いてください。PDF、印刷番号、QR、個人情報は添付しないでください。

## 既存実装との関係

- [Terry-Blossom/NetPrintConnect](https://github.com/Terry-Blossom/NetPrintConnect/blob/master/README.md) は、セブンとシャープ系4チェーンの計5チェーンに対応する既存のMCP・CLIです。番号・期限・QRの取得まで重複します。先方はヘッドレスのアップロード機能を提供します（READMEで確認、実行未検証）。
- [RYO1223/skills の netprint](https://github.com/RYO1223/skills/tree/main/netprint) は、セブン・ファミマ・ローソン向けの既存のブラウザ操作スキルです。

本プロジェクトではデイリーヤマザキ・セイコーマートの京セラ系ルートを含め、選んだ1件の提供元だけをクライアントのブラウザで操作します。ヘッドレス発券はシャープ系のみ試験対応です。既存コードは流用していません。
