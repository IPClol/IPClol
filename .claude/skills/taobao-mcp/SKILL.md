---
name: taobao-mcp
description: Research, analyze or compare Taobao/Tmall (淘宝/天猫) products with the taobao-scraper MCP server (JeremyDong22/taobao_mcp). Use when the user shares a Taobao/Tmall link, a 【淘宝】 share text, an e.tb.cn short link, a 12-13 digit product ID, or asks to research/compare/analyze products, prices, reviews or images on Taobao or Tmall. Also covers installing and configuring the server.
---

# Taobao / Tmall product research (taobao_mcp)

Source: https://github.com/JeremyDong22/taobao_mcp — a Python MCP server that drives a
real Chromium (Playwright, persistent profile) to scrape Taobao/Tmall product pages.

## When to trigger

- Links: `https://e.tb.cn/...`, `detail.tmall.com/item.htm?id=...`, `item.taobao.com/item.htm?id=...`
- Share text like `【淘宝】假一赔四 https://e.tb.cn/h.xxx MF937 「商品名称」` (pass it whole, no need to extract the link)
- A bare product ID (12-13 digits)
- Words: Taobao, Tmall, 淘宝, 天猫, 商品, 分析, 对比, 评价, 价格, research, compare, reviews

## Tools (real names, from server.py)

> The repo README calls the second tool `taobao_fetch_product_info`; the code actually
> registers **`taobao_fetch_product`**. Use whatever name the loaded server exposes
> (look for `mcp__taobao-scraper__*` via ToolSearch).

1. **`taobao_initialize_login`** — no params. **Always call first**, once per session.
   Opens a visible Chromium window on taobao.com and checks login.
   Statuses: `success`, `already_initialized`, `login_required`, `error`.
   On `login_required`: tell the user to scan the QR code in that browser window with the
   Taobao mobile app (扫码登录), then retry. The session is saved in `user_data/chrome_profile`.

2. **`taobao_fetch_product`** — params:
   - `product_url_or_id` (string, required): ID, URL, short link or full share text
   - `offset` (int, default 0)
   - `limit` (int, default 10, max 20) — images per call

   Returns Markdown (title, price, store, ID, parameter table, shipping, shop details,
   guarantees, reviews, Q&A) plus images labelled 📸 gallery / 🔍 detail / 🎨 SKU / ⭐ review,
   and pagination fields `total_count`, `has_more`, `next_offset`. ~10-15k tokens per page.

## Workflow

1. `taobao_initialize_login` (skip if already done this session).
2. `taobao_fetch_product(product_url_or_id=<user text>, offset=0)`.
3. **While `has_more` is true, call again with `offset=next_offset` automatically** — don't
   ask the user "want more images?". Only analyze once `has_more=False`.
   (If the context budget is tight, `limit=20` halves the number of calls.)
4. Then answer: summarize price, specs, seller/shop quality, guarantees, what reviews and
   review photos really show (vs. the ad images), Q&A red flags, and a verdict.
   Reply in the user's language; translate Chinese fields when the user isn't writing Chinese.

Comparing several products: initialize once, fetch each product fully (all pages), then
build a side-by-side table (price, key specs, shop rating, review sentiment, shipping).

## Errors

| Message | Fix |
|---|---|
| `Browser not initialized` | Call `taobao_initialize_login` |
| `Login required` / session expired | Re-run init, user scans QR |
| `Could not extract product ID` | Ask for the direct URL or numeric ID |
| Short link won't resolve | Use direct URL / ID |
| Browser won't open | `playwright install chromium` |

## Install / configure (on the user's own computer)

Needs Python ≥3.10 and a **display** — the QR login happens in a visible browser, so this
does not work in a headless cloud container; run it on the user's Mac/PC.

```bash
git clone https://github.com/JeremyDong22/taobao_mcp.git
cd taobao_mcp
python3 -m venv .venv && source .venv/bin/activate
pip install -e .            # deps: mcp, playwright, aiohttp, pydantic, Pillow
playwright install chromium
```

`.mcp.json` in the project root (Claude Code) or `claude_desktop_config.json` (Claude Desktop)
— use **absolute paths and the venv's Python**:

```json
{
  "mcpServers": {
    "taobao-scraper": {
      "command": "/ABS/PATH/taobao_mcp/.venv/bin/python",
      "args": ["/ABS/PATH/taobao_mcp/server.py"]
    }
  }
}
```

Restart Claude Code / Desktop afterwards. Common mistakes: plain `python3` instead of the
venv Python, relative paths, or a doubled `taobao_mcp/taobao_mcp/` path.
Reset a broken session: delete `user_data/chrome_profile` and re-initialize.

## Limits

Public product pages only; heavy use can hit rate limits / captchas; selectors break when
Taobao changes its page layout; scraping may conflict with Taobao's terms — keep it to
personal research volumes.
