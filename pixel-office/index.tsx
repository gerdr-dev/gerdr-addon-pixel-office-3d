/// <reference path="../gerdr.d.ts" />
// Pixel Office 3D: a rail button that opens the office in the person's own browser. The office isn't drawn inside
// Gerdr: it's a page to watch, not to work in, and a window of Gerdr's own would take a stop in ⌘`. The service
// (service.mjs) serves it on 127.0.0.1 and reports the address; this half only opens it.
export default defineAddon({
  setup(g) {
    const { useEffect, useState } = g.React;
    const zh = g.locale() === "zh";
    const tx = (a: string, b: string) => (zh ? a : b);
    const url = () => g.service.status()?.links?.open;
    const open = () => {
      const u = url();
      // In the App window.open goes to the system's default browser; in a browser, a new tab
      if (u) window.open(u, "_blank", "noopener");
      else g.notify(tx("像素办公室还没起来：设置 → 扩展里看看它的状态", "Pixel Office isn't up yet: see its status in Settings → Add-ons"), { level: "error" });
    };
    // 额度（办公室里画成电表和咖啡豆）：后台服务读不到，这一半每 3 分钟读一次 Claude Code 的 5 小时 / 本周额度发给它；服务（重）启动时也补发一次
    const sendUsage = async () => {
      try {
        const list = await g.usage();
        const a = list.find((x) => x.agent === "claude" && x.data) || list.find((x) => x.data);
        const lim = (k: string) => { const l = a?.data?.limits.find((x) => x.kind === k); return l ? { p: l.percent / 100, resetsAt: l.resetsAt || 0 } : null; };
        const week = lim("weekly_all") || (a?.data?.limits.find((x) => x.windowMins === 10080) ? { p: a!.data!.limits.find((x) => x.windowMins === 10080)!.percent / 100, resetsAt: 0 } : null);
        await g.service.send({ usage: a ? { h5: lim("session"), week, at: a.at || Date.now(), name: a.name } : null });
      } catch {}
    };
    const usageT = setInterval(sendUsage, 3 * 60 * 1000);
    const offStatus = g.service.on("status", (st: any) => { if (st?.state === "running") setTimeout(sendUsage, 1500); });
    setTimeout(sendUsage, 2000);
    g.command({ id: "pixel-office.open", title: tx("打开像素办公室", "Open Pixel Office"), run: open });

    // What a tap on a phone shows (a click on the computer opens the browser instead): 127.0.0.1 is the computer's
    function Block() {
      const [, re] = useState(0);
      useEffect(() => g.service.on("status", () => re((n) => n + 1)), []);
      const u = url();
      return (
        <div className="space-y-1.5 px-3 text-[13px]">
          <div className="font-medium">{tx("像素办公室", "Pixel Office")}</div>
          <div className="text-muted-foreground">
            {u ? tx(`在电脑的浏览器里打开 ${u}`, `Open ${u} in the computer's browser`) : tx("服务还没起来", "The service isn't up yet")}
          </div>
        </div>
      );
    }
    // The rail button only when the "rail" setting is on (off by default: a toy shouldn't take a place on everyone's rail).
    // A settings change doesn't reload the add-on: follow it with g.settings.onChange, or on older Gerdr look once a second
    let off: (() => void) | null = null;
    const sync = () => {
      const on = !!g.settings.get<boolean>("rail");
      if (on && !off) off = g.slot("panel", Block, { title: tx("像素办公室（在浏览器里打开）", "Pixel Office (opens in your browser)"), open: "click", click: () => (open(), false) });
      else if (!on && off) { off(); off = null; }
    };
    sync();
    const unwatch = g.settings.onChange?.(sync);
    const t = unwatch ? null : setInterval(sync, 1000);
    return () => { unwatch?.(); if (t) clearInterval(t); if (off) off(); clearInterval(usageT); offStatus?.(); };
  },
});
