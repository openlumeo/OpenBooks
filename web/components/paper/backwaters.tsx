"use client";

import { useEffect, useRef } from "react";

const mint = "#0e6a47";
const plum = "#6e4fa6";
const lilac = "#ad8fd5";
const light = "#ade6c4";

function paint(canvas: HTMLCanvasElement) {
  const compact = canvas.clientWidth < 980;
  const unit = compact ? 1.25 : 2;
  const w = canvas.width = Math.round(canvas.clientWidth / unit);
  const h = canvas.height = Math.round(canvas.clientHeight / unit);
  const ctx = canvas.getContext("2d");
  if (!ctx || !w || !h) return;
  const water = Math.round(h * (compact ? .83 : .69));
  const margin = compact ? w * .4 : Math.min(w * .32, (w - 352) / 2);
  let seed = 57;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  function dot(x: number, y: number, color: string, alpha: number, width = 1, height = 1) {
    ctx!.fillStyle = color;
    ctx!.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx!.fillRect(Math.round(x), Math.round(y), width, height);
  }

  // The far shore dissolves into morning mist at the centre.
  const sx = compact ? w * .23 : margin * .68;
  const sy = compact ? h * .19 : water - h * .29;
  const radius = compact ? 13 : 21;
  for (let y = -radius; y < radius; y++) {
    const half = Math.round(Math.sqrt(radius ** 2 - y ** 2));
    dot(sx - half, sy + y, lilac, .34 - .13 * y / radius, 2 * half);
  }
  for (const [x,y] of [[17,-12],[30,-18],[40,-11]] as const) {
    [0,0,1,2,1,0,0].forEach((v,i) => dot(sx+x+i,sy+y+v,plum,.52));
  }

  // Palm trunks bend toward the channel. Each frond has a curved spine and hanging leaflets.
  function palm(x: number, base: number, height: number, lean: number, opacity: number) {
    const crown = x + height * lean;
    const top = base - height;
    for (let i = 0; i < height; i++) {
      const t = i / height;
      const width = Math.max(1, Math.round(height * (.045 - .024 * t)));
      dot(x + height * lean * (2*t - t*t), base-i, mint, opacity * (.7 + random()*.3), width);
    }
    for (const direction of [-1,1]) {
      for (let leaf = 0; leaf < 5; leaf++) {
        const reach = height * (.28 + random()*.12) * (leaf === 0 ? .48 : 1);
        const lift = height * (.39 - .097*leaf + random()*.05);
        const drop = height * (.22 + random()*.13);
        for (let i = 0; i <= reach; i++) {
          const t = i / reach;
          const px = crown + i*direction;
          const py = top - lift*t + drop*t*t;
          dot(px,py,mint,opacity);
          const len = height * .11 * Math.sin(Math.PI*t) * (.25 + random());
          for (let j = 1; j < len; j++) {
            dot(px + direction*j*.38,py+j,mint,opacity*(.5 + random()*.4));
          }
        }
      }
    }
  }

  for (const side of [0,1]) {
    const pos = (i: number) => side ? w-1-i : i;
    for (let i = 0; i < margin; i++) {
      const t = i/margin;
      const fade = Math.min(1, (1-t)*2);
      const far = h * (compact ? .035 : .19) * (.84+.16*Math.sin(t*11+side)+.21*Math.cos(t*5)) * (1-t*.6);
      const near = h * (compact ? .025 : .09) * (.6+.25*Math.cos(t*8+side)+random()*.22);
      dot(pos(i),water-far,plum,.13*fade,1,Math.ceil(far));
      dot(pos(i),water-near,mint,.15*fade,1,Math.ceil(near));
      if (i%7===0 && !compact && t<.75) palm(pos(i),water,near+random()*12, .16-random()*.32, .16*fade);
    }
    if (compact) {
      const height = Math.min(h * .14, w * .055);
      palm(pos(2), water, height, side ? -.32 : .32, .48);
      palm(pos(12), water, height * .58, side ? -.16 : .16, .38);
    } else {
      const scale = Math.min(h*.48,margin*.98);
      palm(pos(margin*.09),water,scale*(side ? .8 : .64),side ? -.32 : .21,.42);
      palm(pos(margin*.26),water,scale*(side ? .56 : .98),side ? -.25 : .24,.58);
      if (side) palm(pos(margin*.47),water,scale*.43,-.38,.45);
    }
    for (let i=0; i<margin*.6; i++) {
      const height = Math.max(1, Math.round((1-i/(margin*.6))*(compact ? 6 : 13)*(.5+random())));
      dot(pos(i),water-height,mint,.28+random()*.17,1,height+1);
    }
  }

  // Reflect the actual shoreline in broken horizontal strips.
  const coast = ctx.getImageData(0,0,w,water).data;
  for (let y = 0; y < h-water; y++) {
    const depth = y/(h-water);
    const wave = Math.round(Math.sin(y*1.8)*depth*10);
    for (let x=0; x<w; x++) {
      const fade = (1-depth)**1.6 * Math.max(0,1-Math.min(x,w-x)/(margin*1.5));
      if (!fade) continue;
      const sample = Math.min(w-1,Math.max(0, x+wave+Math.round((random()-.5)*y*.32)));
      const row = Math.max(0,water-1-Math.round(y*1.65));
      const alpha = coast[(row*w+sample)*4+3]! / 255;
      dot(x,water+y,light,fade*.6);
      if (alpha) dot(x,water+y,mint,alpha*fade*.72);
      if (random()<.045) dot(x,water+y,random()<.6 ? "#ffffff" : plum,fade*.62,Math.round(2+random()*14));
    }
  }
}

export function Backwaters() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => paint(canvas));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  return <canvas className="backwaters" ref={ref} aria-hidden="true" />;
}
