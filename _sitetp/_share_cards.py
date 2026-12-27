#!/usr/bin/env python3
"""Share cards, step 2 of 2: draws the 1200x630 link-preview image for each main page from the spec that
_share_cards.js writes. Light "coach" look, Inter (OFL, assets/fonts). Output is byte-for-byte the same for the same
spec, so the data run only commits an image when its record line actually changed.

Usage: python -I _share_cards.py /tmp/share-spec.json assets
Writes assets/share/<page>.png and assets/og-card.png (the card every other page uses).
Rules for every card: no claim of an edge, losses shown, the record dated, paper practice only.
"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HERE, "assets", "fonts")
W, H = 1200, 630
BG, PANEL, LINE = (243, 245, 255), (255, 255, 255), (227, 230, 243)
INK, MUTED, ACCENT = (27, 31, 59), (91, 96, 117), (91, 91, 214)
GREEN, RED = (23, 128, 61), (192, 57, 43)


def font(weight, size):
    return ImageFont.truetype(os.path.join(FONTS, "Inter-%s.otf" % weight), size)


def wrap(d, text, f, width):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if d.textlength(t, font=f) <= width or not cur:
            cur = t
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def base(title, sub):
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((64, 56, 92, 84), 7, fill=ACCENT)
    d.text((106, 70), "bpleone / trade", font=font("SemiBold", 26), fill=INK, anchor="lm")
    y = 130
    tf = font("ExtraBold", 60)
    for ln in wrap(d, title, tf, 1060)[:2]:
        d.text((64, y), ln, font=tf, fill=INK)
        y += 72
    y += 10
    sf = font("Regular", 29)
    for ln in wrap(d, sub, sf, 1040)[:2]:
        d.text((64, y), ln, font=sf, fill=MUTED)
        y += 40
    d.text((64, H - 44), "options.bpleone.com", font=font("SemiBold", 22), fill=ACCENT, anchor="lm")
    d.text((W - 64, H - 44), "Paper practice only, not advice", font=font("Regular", 22), fill=MUTED, anchor="rm")
    return im, d, y


def panel(d, top, bottom):
    d.rounded_rectangle((64, top, W - 64, bottom), 18, fill=PANEL, outline=LINE, width=2)


def record_strip(d, r, as_of, top=372):
    """One rule's record: graded count, won/lost and the paper result, in a white panel. Shrinks to fit."""
    panel(d, top, top + 130)
    d.text((96, top + 32), r["name"] + " record, " + as_of, font=font("SemiBold", 23), fill=MUTED, anchor="lm")
    parts = [("%d of %d graded" % (r["graded"], r["need"]), INK)]
    if r["graded"]:
        parts.append(("Won %d, lost %d" % (r["wins"], r["losses"]), INK))
        parts.append((r["result"], GREEN if r["sign"] > 0 else RED))
    else:
        parts.append(("first results still running", MUTED))
    size = 44
    while size > 26:
        big = font("ExtraBold", size)
        total = sum(d.textlength(t, font=big) for t, _ in parts) + 50 * (len(parts) - 1)
        if total <= W - 192:
            break
        size -= 2
    x = 96
    for i, (t, c) in enumerate(parts):
        if i:
            d.text((x + 25, top + 86), "\u00b7", font=big, fill=MUTED, anchor="mm")
            x += 50
        d.text((x, top + 86), t, font=big, fill=c, anchor="lm")
        x += d.textlength(t, font=big)
    return top + 130


def verdict_line(d, text, y):
    d.text((64, y), text, font=font("SemiBold", 24), fill=ACCENT, anchor="lm")


def rules_table(d, rules, as_of, top=318):
    panel(d, top, top + 232)
    d.text((96, top + 34), "Graded so far, " + as_of, font=font("SemiBold", 22), fill=MUTED, anchor="lm")
    f, fb = font("Regular", 30), font("ExtraBold", 30)
    y = top + 84
    for r in rules:
        d.text((96, y), r["name"], font=fb, fill=INK, anchor="lm")
        d.text((560, y), "%d of %d" % (r["graded"], r["need"]), font=f, fill=INK, anchor="lm")
        col = GREEN if r["sign"] > 0 else (RED if r["sign"] < 0 else MUTED)
        d.text((W - 96, y), r["result"], font=fb if r["graded"] else f, fill=col, anchor="rm")
        y += 52
    return top + 232


def hidden_tile(im, d):
    """The replay card's picture: a question-mark tile. No chart, no name, no dates, so it gives nothing away."""
    x0, y0, s = 900, 330, 200
    d.rounded_rectangle((x0, y0, x0 + s, y0 + s), 28, fill=PANEL, outline=LINE, width=3)
    d.text((x0 + s / 2, y0 + s / 2 + 4), "?", font=font("ExtraBold", 140), fill=ACCENT, anchor="mm")


def build(spec, outdir):
    R = {r["key"]: r for r in spec["rules"]}
    pick, as_of = R.get("pick"), spec.get("asOf", "")
    early = "Too early to tell: the site waits for 30 graded results, and its back-test found no edge."
    cards = {}

    im, d, y = base("SPY and QQQ, read in plain English", "Trend, momentum and key levels every day, plus 42 more names. Free, with delayed prices.")
    record_strip(d, pick, as_of, y + 26)
    cards["index"] = im

    im, d, y = base("One SPY or QQQ pick a day, every result kept", "A call, a put or no trade from chart rules, with the stop, the target and the expiry.")
    end = record_strip(d, pick, as_of, y + 22)
    verdict_line(d, early, end + 28)
    cards["ta-pick"] = im

    im, d, y = base("Is it working yet?", "Three paper rules, each against coin flips on the same days. Losses stay in.")
    end = rules_table(d, spec["rules"], as_of, y + 26)
    cards["working"] = im

    im, d, y = base("Every open paper play, with its stop and target", "Calls and puts from four chart checks on 44 names, graded when they end.")
    record_strip(d, R.get("plays"), as_of, y + 26)
    cards["open-plays"] = im

    im, d, y = base("Replay a month", "A real past chart, one day at a time, with pretend money. The name and dates stay hidden until the end.")
    hidden_tile(im, d)
    d.text((64, 440), "Buy a call, buy a put, sell or wait.", font=font("SemiBold", 30), fill=INK)
    d.text((64, 486), "Then see how you did against just holding.", font=font("Regular", 28), fill=MUTED)
    cards["month-replay"] = im

    statics = {
        "options-basics": ("How options work, in 7 short lessons", "Calls and puts, strike and expiry, time decay and implied volatility, each with a real past example.", ["Calls and puts", "Time decay", "Implied volatility"]),
        "learn": ("Learn to read a chart, in 8 short lessons", "Price bars, trend, RSI, MACD, support and resistance, and where to put a stop. A quick check after each.", ["Trend", "RSI and MACD", "Setting a stop"]),
        "practice": ("Practice with $10,000 of paper money", "Shares, calls or puts on 44 names, with a stop, a target and a reason for every trade. No sign-up.", ["No real money", "Saved on your device", "A stop and target on each"]),
        "vol-sheet": ("This week's expected move for 44 stocks", "The priced move from straddles, week vs 30-day implied volatility and put skew, from delayed option chains.", ["Expected move", "IV week vs month", "Put skew"]),
    }
    for key, (t, s, chips) in statics.items():
        im, d, y = base(t, s)
        x, cf = 64, font("SemiBold", 26)
        for c in chips:
            w = d.textlength(c, font=cf) + 48
            d.rounded_rectangle((x, 430, x + w, 486), 28, fill=PANEL, outline=LINE, width=2)
            d.text((x + w / 2, 458), c, font=cf, fill=INK, anchor="mm")
            x += w + 16
        cards[key] = im

    im, d, y = base("Charts in plain English, and paper practice", "SPY, QQQ and 42 more names, read after every close. Every pick is graded and the losses stay in the record.")
    record_strip(d, pick, as_of, y + 26)
    cards["default"] = im

    os.makedirs(os.path.join(outdir, "share"), exist_ok=True)
    for key, im in cards.items():
        p = os.path.join(outdir, "og-card.png") if key == "default" else os.path.join(outdir, "share", key + ".png")
        im.save(p, optimize=True)
    return sorted(cards)


if __name__ == "__main__":
    spec = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "/tmp/share-spec.json"))
    print("share cards:", ", ".join(build(spec, sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "assets"))))
