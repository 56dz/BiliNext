# -*- coding: utf-8 -*-
"""生成 BiliNext 蓝色(#00AEEC)到粉色(#FB7299)渐变图标（PNG 位图，4 倍超采样抗锯齿）。"""

import os
import re
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageChops

SS = 4
OUT = 48
S = OUT * SS
STROKE = 0.09

BLUE = (0, 174, 236)
PINK = (251, 114, 153)
GRAY_DARK = (63, 71, 86, 255)      # 浅色模式：灰色偏黑
GRAY_DARK_ON = (24, 25, 28, 255)   # 浅色模式选中：更深灰黑
GRAY_LIGHT = (203, 213, 225, 255)  # 深色模式：灰色偏白
GRAY_LIGHT_ON = (255, 255, 255, 255) # 深色模式选中：纯白
PINK_SOLID = (251, 114, 153, 255)  # 点赞/投币/收藏激活态：B站粉

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
ICONS_DIR = os.path.join(ROOT, 'src', 'assets', 'icons')


def make_gradient_canvas(size, c1, c2):
    """生成从左上(c1)到右下(c2)的线性渐变 RGB 图。"""
    im = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    px = im.load()
    denom = max(1, (size - 1) * 2)
    for y in range(size):
        for x in range(size):
            t = (x + y) / denom
            r = int(c1[0] + (c2[0] - c1[0]) * t)
            g = int(c1[1] + (c2[1] - c1[1]) * t)
            b = int(c1[2] + (c2[2] - c1[2]) * t)
            px[x, y] = (r, g, b, 255)
    return im


def apply_mask_gradient(mask_img, c1=BLUE, c2=PINK):
    grad = make_gradient_canvas(mask_img.size[0], c1, c2)
    grad.putalpha(mask_img)
    return grad


def apply_mask_solid(mask_img, color):
    im = Image.new('RGBA', mask_img.size, color[:3] + (0,))
    im.putalpha(mask_img)
    return im


def new_mask(size=S):
    im = Image.new('L', (size, size), 0)
    return im, ImageDraw.Draw(im)


def outline_of(m, px):
    k = max(3, int(px) | 1)
    eroded = m.filter(ImageFilter.MinFilter(k))
    return ImageChops.subtract(m, eroded)


def save_icon(im, path, out_size=OUT):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    small = im.resize((out_size, out_size), Image.LANCZOS)
    small.save(path, 'PNG')


def draw_tv_logo(size=S):
    """B 站小电视标志：天线 + 圆角机身 + 眼睛。"""
    m, d = new_mask(size)
    u = size / 24.0
    lw = max(2, int(2.2 * u))
    # 天线
    d.line([(7.5 * u, 3.2 * u), (11.5 * u, 7.2 * u)], fill=255, width=lw)
    d.line([(16.5 * u, 3.2 * u), (12.5 * u, 7.2 * u)], fill=255, width=lw)
    # 机身外框减去内框
    outer, do = new_mask(size)
    do.rounded_rectangle([2.5 * u, 6.8 * u, 21.5 * u, 20.5 * u], radius=3.5 * u, fill=255)
    inner, di = new_mask(size)
    di.rounded_rectangle([4.6 * u, 8.9 * u, 19.4 * u, 18.4 * u], radius=2.0 * u, fill=255)
    body = ImageChops.subtract(outer, inner)
    m = ImageChops.lighter(m, body)
    d = ImageDraw.Draw(m)
    # 双眼
    d.ellipse([7.4 * u, 11.8 * u, 9.8 * u, 14.8 * u], fill=255)
    d.ellipse([14.2 * u, 11.8 * u, 16.6 * u, 14.8 * u], fill=255)
    return m


def draw_home():
    m, d = new_mask()
    u = S / 24.0
    lw = max(2, int(2.1 * u))
    # 屋顶
    d.line([(3 * u, 11 * u), (12 * u, 3.5 * u), (21 * u, 11 * u)], fill=255, width=lw, joint='curve')
    # 墙体与门
    d.line([(5.5 * u, 10 * u), (5.5 * u, 20 * u), (18.5 * u, 20 * u), (18.5 * u, 10 * u)], fill=255, width=lw)
    d.line([(9.8 * u, 20 * u), (9.8 * u, 14.5 * u), (14.2 * u, 14.5 * u), (14.2 * u, 20 * u)], fill=255, width=lw)
    return m


def draw_hot():
    m, d = new_mask()
    u = S / 24.0
    # 实心火焰外轮廓再腐蚀成线框
    pts = [
        (12 * u, 2.5 * u),
        (15.5 * u, 6.5 * u),
        (18.5 * u, 10.5 * u),
        (18.5 * u, 15.0 * u),
        (16.0 * u, 19.5 * u),
        (12.0 * u, 21.0 * u),
        (8.0 * u, 19.5 * u),
        (5.5 * u, 15.0 * u),
        (6.0 * u, 10.5 * u),
        (8.8 * u, 7.5 * u),
        (9.8 * u, 10.5 * u),
        (11.2 * u, 6.8 * u),
    ]
    d.polygon(pts, fill=255)
    ring = outline_of(m, 2.2 * u)
    # 内部小火苗
    dr = ImageDraw.Draw(ring)
    dr.ellipse([10.0 * u, 13.5 * u, 14.0 * u, 17.8 * u], fill=255)
    return ring


def draw_msg():
    m, d = new_mask()
    u = S / 24.0
    outer, do = new_mask()
    do.rounded_rectangle([3 * u, 4 * u, 21 * u, 17 * u], radius=3.5 * u, fill=255)
    do.polygon([(7 * u, 16.5 * u), (5 * u, 21 * u), (11.5 * u, 16.5 * u)], fill=255)
    inner, di = new_mask()
    di.rounded_rectangle([5.1 * u, 6.1 * u, 18.9 * u, 14.9 * u], radius=2.0 * u, fill=255)
    m = ImageChops.subtract(outer, inner)
    d = ImageDraw.Draw(m)
    # 三个消息点
    for cx in (8.5, 12.0, 15.5):
        d.ellipse([(cx - 1.0) * u, 9.5 * u, (cx + 1.0) * u, 11.5 * u], fill=255)
    return m


def draw_mine():
    m, d = new_mask()
    u = S / 24.0
    lw = max(2, int(2.1 * u))
    # 头部圆环
    d.ellipse([8 * u, 3.5 * u, 16 * u, 11.5 * u], outline=255, width=lw)
    # 肩部弧线
    d.arc([4 * u, 13.5 * u, 20 * u, 26 * u], start=195, end=345, fill=255, width=lw)
    return m


def draw_setting():
    m, d = new_mask()
    u = S / 24.0
    cx, cy = 12 * u, 12 * u
    # 外齿圈
    for i in range(8):
        ang = i * math.pi / 4.0
        tx = cx + math.cos(ang) * 8.0 * u
        ty = cy + math.sin(ang) * 8.0 * u
        d.ellipse([tx - 1.8 * u, ty - 1.8 * u, tx + 1.8 * u, ty + 1.8 * u], fill=255)
    d.ellipse([5.0 * u, 5.0 * u, 19.0 * u, 19.0 * u], fill=255)
    # 镂空内圆
    hole, dh = new_mask()
    dh.ellipse([8.6 * u, 8.6 * u, 15.4 * u, 15.4 * u], fill=255)
    m = ImageChops.subtract(m, hole)
    ring = outline_of(m, 2.0 * u)
    return ring


def render_svg_mask(svg_path, out_size=128, pad_ratio=0.10):
    """Parse SVG path (M/L/H/V/C/Z, fill-rule=evenodd) into an antialiased L-mode mask."""
    with open(svg_path, 'r', encoding='utf-8') as f:
        text = f.read()
    vb = re.search(r'viewBox="0 0 ([0-9.]+) ([0-9.]+)"', text)
    vb_w = float(vb.group(1)) if vb else 18.0
    vb_h = float(vb.group(2)) if vb else 18.0
    vb_dim = max(vb_w, vb_h)
    m = re.search(r'd="([^"]+)"', text)
    if not m:
        raise ValueError('No path d found in ' + svg_path)
    tokens = re.findall(r'[MLHVCZmlhvcz]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?', m.group(1))
    ss = 8
    canvas_s = out_size * ss
    scale = (canvas_s * (1.0 - 2.0 * pad_ratio)) / vb_dim
    off_x = (canvas_s - vb_w * scale) / 2.0
    off_y = (canvas_s - vb_h * scale) / 2.0

    def to_px(x, y):
        return (x * scale + off_x, y * scale + off_y)

    subpaths = []
    cur_pts = []
    cx, cy = 0.0, 0.0
    sx, sy = 0.0, 0.0
    i = 0
    cmd = ''
    while i < len(tokens):
        tk = tokens[i]
        if tk.isalpha():
            cmd = tk
            i += 1
            if cmd in ('Z', 'z'):
                if cur_pts:
                    subpaths.append(cur_pts)
                    cur_pts = []
                cx, cy = sx, sy
            continue
        if cmd == 'M':
            if cur_pts:
                subpaths.append(cur_pts)
                cur_pts = []
            cx, cy = float(tokens[i]), float(tokens[i + 1])
            sx, sy = cx, cy
            cur_pts.append(to_px(cx, cy))
            i += 2
            cmd = 'L'
        elif cmd == 'L':
            cx, cy = float(tokens[i]), float(tokens[i + 1])
            cur_pts.append(to_px(cx, cy))
            i += 2
        elif cmd == 'H':
            cx = float(tokens[i])
            cur_pts.append(to_px(cx, cy))
            i += 1
        elif cmd == 'V':
            cy = float(tokens[i])
            cur_pts.append(to_px(cx, cy))
            i += 1
        elif cmd == 'C':
            x1, y1 = float(tokens[i]), float(tokens[i + 1])
            x2, y2 = float(tokens[i + 2]), float(tokens[i + 3])
            x3, y3 = float(tokens[i + 4]), float(tokens[i + 5])
            x0, y0 = cx, cy
            steps = 28
            for step in range(1, steps + 1):
                t = step / float(steps)
                mt = 1.0 - t
                px_v = (mt**3) * x0 + 3 * (mt**2) * t * x1 + 3 * mt * (t**2) * x2 + (t**3) * x3
                py_v = (mt**3) * y0 + 3 * (mt**2) * t * y1 + 3 * mt * (t**2) * y2 + (t**3) * y3
                cur_pts.append(to_px(px_v, py_v))
            cx, cy = x3, y3
            i += 6
        else:
            raise ValueError('Unsupported SVG cmd: ' + cmd)
    if cur_pts:
        subpaths.append(cur_pts)

    acc = np.zeros((canvas_s, canvas_s), dtype=np.uint8)
    for pts in subpaths:
        if len(pts) < 3:
            continue
        sub_im = Image.new('L', (canvas_s, canvas_s), 0)
        ImageDraw.Draw(sub_im).polygon(pts, fill=255)
        acc ^= np.array(sub_im, dtype=np.uint8)

    return Image.fromarray(acc, mode='L')


def render_svg_solid(svg_path, color, out_size=48, pad_ratio=0.10):
    mask = render_svg_mask(svg_path, out_size=out_size, pad_ratio=pad_ratio)
    out_im = Image.new('RGBA', mask.size, color[:3] + (0,))
    out_im.putalpha(mask)
    return out_im.resize((out_size, out_size), Image.LANCZOS)


def draw_back_arrow():
    m, d = new_mask()
    u = S / 24.0
    lw = max(2, int(2.3 * u))
    d.line([(15 * u, 5 * u), (8 * u, 12 * u), (15 * u, 19 * u)], fill=255, width=lw, joint='curve')
    return m


def main():
    svg_dir = os.path.join(ROOT, 'svg')

    # 1. app_icon (白色 svg/ico.svg，与 PenBili 对齐：256x256 无留白)
    ico_svg = os.path.join(svg_dir, 'ico.svg')
    app_im = render_svg_solid(ico_svg, (255, 255, 255, 255), out_size=256, pad_ratio=0.0)
    app_im.save(os.path.join(ROOT, 'app_icon.png'), 'PNG')

    # 2. 软件内 Logo（灰色偏黑 / 灰色偏白，抛弃蓝粉渐变）
    logo_light = render_svg_solid(ico_svg, GRAY_DARK, out_size=60, pad_ratio=0.08)
    logo_dark = render_svg_solid(ico_svg, GRAY_LIGHT, out_size=60, pad_ratio=0.08)
    logo_light.save(os.path.join(ICONS_DIR, 'logo.png'), 'PNG')
    logo_light.save(os.path.join(ICONS_DIR, 'logo_light.png'), 'PNG')
    logo_dark.save(os.path.join(ICONS_DIR, 'logo_dark.png'), 'PNG')

    # 3. 侧边栏 5 个图标：浅色=灰色偏黑，深色=灰色偏白（抛弃蓝粉渐变）
    specs = [
        ('tab_home', draw_home()),
        ('tab_hot', draw_hot()),
        ('tab_msg', draw_msg()),
        ('tab_mine', draw_mine()),
        ('tab_set', draw_setting()),
    ]
    for name, mask_img in specs:
        save_icon(apply_mask_solid(mask_img, GRAY_DARK), os.path.join(ICONS_DIR, name + '.png'), OUT)
        save_icon(apply_mask_solid(mask_img, GRAY_DARK_ON), os.path.join(ICONS_DIR, name + '_on.png'), OUT)
        save_icon(apply_mask_solid(mask_img, GRAY_DARK), os.path.join(ICONS_DIR, name + '_light.png'), OUT)
        save_icon(apply_mask_solid(mask_img, GRAY_DARK_ON), os.path.join(ICONS_DIR, name + '_light_on.png'), OUT)
        save_icon(apply_mask_solid(mask_img, GRAY_LIGHT), os.path.join(ICONS_DIR, name + '_dark.png'), OUT)
        save_icon(apply_mask_solid(mask_img, GRAY_LIGHT_ON), os.path.join(ICONS_DIR, name + '_dark_on.png'), OUT)

    # 4. 点赞/投币/收藏（源自 BiliNext/svg）+ 返回箭头
    svg_actions = [
        ('like', os.path.join(svg_dir, '点赞.svg')),
        ('coin', os.path.join(svg_dir, '投币.svg')),
        ('star', os.path.join(svg_dir, '收藏.svg')),
    ]
    for name, spath in svg_actions:
        render_svg_solid(spath, GRAY_DARK, out_size=52, pad_ratio=0.10).save(os.path.join(ICONS_DIR, name + '_light.png'), 'PNG')
        render_svg_solid(spath, GRAY_LIGHT, out_size=52, pad_ratio=0.10).save(os.path.join(ICONS_DIR, name + '_dark.png'), 'PNG')
        render_svg_solid(spath, PINK_SOLID, out_size=52, pad_ratio=0.10).save(os.path.join(ICONS_DIR, name + '_on.png'), 'PNG')

    back_m = draw_back_arrow()
    save_icon(apply_mask_solid(back_m, GRAY_DARK), os.path.join(ICONS_DIR, 'back_light.png'), OUT)
    save_icon(apply_mask_solid(back_m, GRAY_LIGHT), os.path.join(ICONS_DIR, 'back_dark.png'), OUT)

    print('Generated gray-dark/gray-light logo, tab icons, and SVG action icons in', ICONS_DIR)


if __name__ == '__main__':
    main()
