#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Generador de assets pixel-art AVANZADO  v3
"Defensa del Huascar: Oleadas del Pacifico"
Tecnicas: rampas de 6 tonos con temperatura de color, dithering ordenado (Bayer),
reflejos especulares, core shadows, oclusion ambiental, contorno selectivo (selout),
reflejos en el agua, banderas ondeantes y humo volumetrico.
"""
import os, json, base64, io, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops

random.seed(1879)
OUT="/mnt/user-data/outputs"; ASSETS=os.path.join(OUT,"assets"); os.makedirs(ASSETS,exist_ok=True)

# ---- Rampas: sombra FRIA (oscuro) -> luz CALIDA (claro), 6 tonos ----
STEEL =[(14,26,34),(30,46,58),(52,74,88),(86,116,132),(142,178,196),(216,238,246)]
BRASS =[(58,40,18),(98,70,30),(150,112,48),(201,156,76),(236,198,122),(255,246,206)]
TEAL  =[(10,40,36),(20,66,56),(36,102,82),(70,148,116),(120,198,160),(200,242,216)]
WOOD  =[(34,22,14),(64,44,26),(104,74,44),(152,114,70),(198,162,110),(240,216,170)]
MAROON=[(28,14,14),(54,26,26),(94,44,44),(142,74,74),(188,112,112),(234,180,180)]
STONE =[(64,58,48),(98,90,74),(136,126,106),(178,168,144),(212,204,180),(240,234,214)]
SAND  =[(80,60,34),(118,92,54),(160,130,84),(200,172,118),(230,208,158),(252,240,202)]
DARK  =[(8,10,12),(18,22,26),(34,40,46),(56,64,72),(84,96,106),(120,136,148)]
FOAM=(170,224,242); FOAM_D=(110,180,208); RED=(214,34,44); WHITE=(240,233,216)
INK=(8,16,22); GLOWO=(255,176,60); GLOWY=(255,238,176); SPEC=(255,252,242)

DEJ_BOLD="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
DEJ_SER ="/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"
POPPINS ="/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf"
def F(p,s): return ImageFont.truetype(p,s)
def newimg(w,h):
    im=Image.new("RGBA",(w,h),(0,0,0,0)); return im,ImageDraw.Draw(im)

BAYER=np.array([[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]],float)/16.0

def band(im, poly, ramp, top, bot, dith=True):
    """Sombreado por bandas con dithering ordenado (luz arriba)."""
    W,H=im.size
    m=Image.new("L",(W,H),0); ImageDraw.Draw(m).polygon(poly,fill=255)
    mask=np.array(m)>0
    rmp=np.array(ramp,float); n=len(rmp)
    ys=np.arange(H).reshape(-1,1)
    t=np.clip((ys-top)/max(1,bot-top),0,0.9999)
    f=np.repeat((1-t)*(n-1),W,axis=1)
    if dith:
        bt=np.tile(BAYER,(H//4+1,W//4+1))[:H,:W]
        idx=np.floor(f+bt).astype(int)
    else:
        idx=np.round(f).astype(int)
    idx=np.clip(idx,0,n-1)
    layer=np.zeros((H,W,4),np.uint8)
    layer[...,:3]=rmp[idx].astype(np.uint8)
    layer[...,3]=np.where(mask,255,0)
    im.alpha_composite(Image.fromarray(layer,"RGBA"))

def band_rect(im,box,ramp,dith=True):
    x0,y0,x1,y1=box; band(im,[(x0,y0),(x1,y0),(x1,y1),(x0,y1)],ramp,y0,y1,dith)

def shaded_dome(im, box, ramp):
    x0,y0,x1,y1=box; h=y1-y0
    tmp=Image.new("RGBA",im.size,(0,0,0,0))
    band(tmp,[(x0,y0),(x1,y0),(x1,y1),(x0,y1)],ramp,y0,y1)
    m=Image.new("L",im.size,0)
    ImageDraw.Draw(m).pieslice([x0,y0,x1,y0+2*h],180,360,fill=255)
    tmp.putalpha(ImageChops.multiply(tmp.split()[3],m))
    im.alpha_composite(tmp)

def ao(im, p1, p2, w=4, s=120):
    ov=Image.new("RGBA",im.size,(0,0,0,0))
    ImageDraw.Draw(ov).line([p1,p2],fill=(0,0,0,s),width=w)
    ov=ov.filter(ImageFilter.GaussianBlur(1.4))
    ov.putalpha(ImageChops.multiply(ov.split()[3], im.split()[3]))
    im.alpha_composite(ov)

def spec(d,p1,p2,col=SPEC,w=1): d.line([p1,p2],fill=col+(255,),width=w)
def specdot(d,x,y,r=1,col=SPEC): d.ellipse([x-r,y-r,x+r,y+r],fill=col+(255,))
def rivets(d,pts,col=(16,20,24),r=1):
    for (x,y) in pts: d.ellipse([x-r,y-r,x+r,y+r],fill=col+(255,))

def glow(im,x,y,r,col=GLOWO):
    g=Image.new("RGBA",im.size,(0,0,0,0)); gd=ImageDraw.Draw(g)
    for rr,aa in [(r*2.2,46),(r*1.4,100),(r*0.8,200)]:
        gd.ellipse([x-rr,y-rr,x+rr,y+rr],fill=col+(aa,))
    im.alpha_composite(g)

def volsmoke(im,pts):
    g=Image.new("RGBA",im.size,(0,0,0,0)); gd=ImageDraw.Draw(g)
    for (x,y,r,dn,*c) in pts:
        base=c[0] if c else (204,214,222)
        for rr,aa in [(r,int(38*dn)),(r*0.64,int(78*dn)),(r*0.34,int(150*dn))]:
            gd.ellipse([x-rr,y-rr,x+rr,y+rr],fill=base+(aa,))
    im.alpha_composite(g.filter(ImageFilter.GaussianBlur(1.7)))

def selout(im,dark=(6,12,18)):
    a=im.split()[3]; mask=a.point(lambda p:255 if p>30 else 0)
    dil=mask.filter(ImageFilter.MaxFilter(3))
    edge=ImageChops.subtract(dil,mask)
    out=Image.new("RGBA",im.size,(0,0,0,0)); od=ImageDraw.Draw(out)
    od.bitmap((0,0),edge,fill=dark+(255,))
    out.alpha_composite(im); return out

def wave_flag(im,x,y,w,h,cols,amp=1.0,waves=1.2,phase=0.4):
    """Bandera de franjas verticales con ondulacion suave y legible."""
    d=ImageDraw.Draw(im); nb=len(cols)
    for cx in range(w):
        ph=phase+cx/max(1,w)*waves*2*math.pi
        off=int(round(amp*math.sin(ph)))
        ci=min(nb-1,int(cx/max(1,w)*nb)); col=cols[ci]
        sh=0.90+0.10*math.cos(ph)                       # sombra de pliegue muy sutil
        c=tuple(min(255,int(v*sh)) for v in col)
        d.line([(x+cx,y+off),(x+cx,y+h-1+off)],fill=c+(255,),width=1)
    # asta a la izquierda
    d.line([(x-1,y-2),(x-1,y+h+2)],fill=(60,52,40,255),width=1)

def pennant(im,x,y,h=9,col=RED):
    """Banderin triangular simple."""
    d=ImageDraw.Draw(im)
    d.line([(x,y-2),(x,y+h)],fill=(60,52,40,255),width=2)
    d.polygon([(x,y),(x+16,y+h//2-1),(x,y+h-1)],fill=col+(255,))
    d.line([(x,y),(x+16,y+h//2-1)],fill=INK+(150,),width=1)

def water_reflect(im, ytop, ywater, x0, x1, fade=0.34, wob=1.7, tint=(46,98,130)):
    arr=np.array(im); h=ywater-ytop; w=x1-x0
    if h<=0 or w<=0: return
    crop=arr[ytop:ywater, x0:x1][::-1].copy()
    depth=(np.arange(h)/max(1,h)).reshape(-1,1)
    asc=(1-depth)
    out=np.zeros_like(crop)
    for ry in range(h):
        dx=int(round(wob*math.sin(ry*0.5)))
        out[ry]=np.roll(crop[ry],dx,axis=0)
    al=out[...,3].astype(float)*fade*asc
    for c in range(3):
        out[...,c]=(out[...,c]*0.5+tint[c]*0.5).astype(np.uint8)
    out[...,3]=np.clip(al,0,255).astype(np.uint8)
    im.alpha_composite(Image.fromarray(out,"RGBA"),(x0,ywater))

# ===========================================================================
#  HUASCAR  -> DERECHA   160x94
# ===========================================================================
def draw_huascar(W=160,H=94):
    im,d=newimg(W,H); wl=70
    hull=[(20,52),(132,52),(150,60),(146,wl),(22,wl)]
    band(im,hull,STEEL,50,wl)
    band(im,[(146,58),(160,64),(146,wl)],STEEL,58,wl)
    ao(im,(22,53),(132,53),3,90)                       # sombra bajo cubierta
    spec(d,(24,52),(130,52))                            # rim cubierta
    d.line([(22,wl),(146,wl)],fill=FOAM+(255,),width=1)
    # portillas con brillo
    for x in range(34,130,12):
        glow(im,x,61,2,GLOWY); d.ellipse([x-1,60,x+1,62],fill=(255,240,186,255)); specdot(d,x-1,60,0)
    # chimenea
    band_rect(im,(40,20,54,52),STEEL)
    band_rect(im,(40,22,54,27),BRASS); band_rect(im,(40,40,54,44),BRASS)
    ao(im,(40,49),(54,49),4,120); spec(d,(41,20),(41,52)); spec(d,(41,20),(53,20))
    d.rectangle([41,20,53,23],fill=(18,22,26,255))      # boca oscura
    # torreta
    band_rect(im,(64,40,100,54),STEEL); ao(im,(64,41),(100,41),3,80)
    shaded_dome(im,(64,30,100,40),STEEL)
    spec(d,(66,30),(98,30)); rivets(d,[(70,35),(82,32),(94,35)])
    for gy in (45,50):
        band_rect(im,(98,gy-1,128,gy+1),BRASS); spec(d,(99,gy-1),(126,gy-1))
        glow(im,128,gy,3,GLOWO); d.ellipse([126,gy-2,131,gy+2],fill=(36,28,22,255))
    # mastil
    d.line([(104,14),(104,40)],fill=STEEL[1]+(255,),width=2); spec(d,(103,16),(103,38))
    im=selout(im); d=ImageDraw.Draw(im)
    wave_flag(im,104,11,26,8,[RED,WHITE,RED],amp=1.0,waves=1.2)
    volsmoke(im,[(48,12,7,1.0),(40,4,9,0.8),(30,-3,11,0.5),(20,-8,9,0.3)])
    water_reflect(im,52,wl,18,150)
    return im

# ===========================================================================
#  CAÑON COSTERO -> DERECHA   160x94
# ===========================================================================
def draw_canon(W=160,H=94):
    im,d=newimg(W,H)
    band(im,[(12,80),(118,80),(106,68),(20,68)],SAND,66,82); ao(im,(20,69),(106,69),3,90)
    for x in range(26,104,16):
        band_rect(im,(x-9,52,x+9,64),SAND); d.arc([x-9,46,x+9,64],180,360,fill=(70,52,30,255),width=1)
        spec(d,(x-7,53),(x+5,53))
    # rueda
    d.ellipse([46,60,74,88],fill=WOOD[1]+(255,)); d.ellipse([50,64,70,84],fill=WOOD[2]+(255,))
    d.ellipse([54,68,66,80],fill=WOOD[0]+(255,))
    for a in range(0,360,45):
        x=60+int(11*math.cos(math.radians(a))); y=74+int(11*math.sin(math.radians(a)))
        d.line([(60,74),(x,y)],fill=WOOD[1]+(255,),width=2)
    d.ellipse([56,70,64,78],fill=(28,18,10,255)); specdot(d,58,66,1)
    # cañon bronce
    bar=[(56,64),(66,56),(120,30),(128,42),(70,72)]
    band(im,bar,BRASS,30,72); spec(d,(67,56),(120,31),SPEC,1)   # brillo cañón
    d.ellipse([52,58,70,76],fill=BRASS[1]+(255,)); d.ellipse([56,62,66,72],fill=BRASS[3]+(255,)); specdot(d,58,63,1)
    glow(im,124,34,6); d.ellipse([118,28,132,42],fill=BRASS[0]+(255,)); d.ellipse([121,31,129,39],fill=(30,20,14,255))
    im=selout(im); d=ImageDraw.Draw(im)
    pennant(im,22,45,9,RED)
    volsmoke(im,[(126,30,5,0.5,(220,210,200)),(132,24,6,0.3,(220,210,200))])
    return im

# ===========================================================================
#  TORRE ARTILLADA -> DERECHA   160x94
# ===========================================================================
def draw_torre(W=160,H=94):
    im,d=newimg(W,H)
    band_rect(im,(40,68,98,86),STONE); ao(im,(40,69),(98,69),3,80)
    for x in range(48,98,16): d.line([(x,69),(x,85)],fill=STONE[1]+(180,),width=1)
    band(im,[(46,38),(92,38),(92,70),(46,70)],STEEL,36,70); ao(im,(46,67),(92,67),3,90)
    band_rect(im,(46,52,92,58),BRASS); spec(d,(47,52),(90,52))
    rivets(d,[(x,y) for x in (50,88) for y in range(44,68,6)]); rivets(d,[(x,42) for x in range(52,92,8)])
    band_rect(im,(44,26,94,40),STEEL); ao(im,(44,27),(94,27),3,70)
    shaded_dome(im,(44,16,94,26),STEEL); spec(d,(46,16),(92,16)); rivets(d,[(54,21),(69,18),(84,21)])
    bar=[(68,30),(78,24),(140,6),(146,20),(74,40)]
    band(im,bar,STEEL,6,40); spec(d,(78,24),(140,7),SPEC,1)
    glow(im,142,12,6); d.ellipse([136,5,150,19],fill=BRASS[0]+(255,)); d.ellipse([139,8,147,16],fill=(28,20,16,255))
    im=selout(im); d=ImageDraw.Draw(im)
    pennant(im,96,16,8,RED)
    return im

# ===========================================================================
#  ENEMIGO LIGERO (torpedero) -> IZQUIERDA   160x94
# ===========================================================================
def draw_enemy_light(W=160,H=94):
    im,d=newimg(W,H); wl=66
    hull=[(8,46),(28,38),(140,38),(150,wl-8),(146,wl),(12,wl)]
    band(im,hull,TEAL,38,wl); band(im,[(12,wl-6),(0,wl-2),(8,46)],TEAL,46,wl)
    ao(im,(28,39),(140,39),3,80); spec(d,(30,38),(138,38))
    d.line([(12,wl),(146,wl)],fill=FOAM+(255,),width=1)
    band_rect(im,(24,48,140,53),[(150,40,40),(176,52,52),(200,66,66),(216,86,86),(228,120,120),(240,170,170)])
    for yy in (44,52,60): d.line([(150,yy),(W,yy)],fill=(206,234,234,110),width=2)
    band_rect(im,(8,33,30,37),DARK); glow(im,8,35,3); specdot(d,28,33,0)
    band_rect(im,(26,28,40,38),TEAL); spec(d,(27,28),(39,28))
    d.polygon([(70,18),(80,18),(86,38),(74,38)],fill=TEAL[1]+(255,)); spec(d,(71,19),(75,37))
    d.line([(96,16),(96,38)],fill=TEAL[0]+(255,),width=2)
    im=selout(im); d=ImageDraw.Draw(im)
    volsmoke(im,[(86,12,6,0.9),(94,6,8,0.6),(104,1,9,0.35)])
    water_reflect(im,38,wl,0,150,tint=(34,90,80))
    return im

# ===========================================================================
#  ENEMIGO FRAGATA -> IZQUIERDA   160x94
# ===========================================================================
def draw_enemy_frigate(W=160,H=94):
    im,d=newimg(W,H); wl=72
    hull=[(10,46),(30,34),(138,34),(150,44),(146,wl),(14,wl)]
    band(im,hull,WOOD,34,wl); band(im,[(14,wl-6),(2,wl-2),(10,46)],WOOD,46,wl)
    ao(im,(30,35),(138,35),3,80); spec(d,(32,34),(136,34))
    for yy in (44,52,60): d.line([(16,yy),(144,yy)],fill=WOOD[1]+(170,),width=1)
    band_rect(im,(20,40,140,45),BRASS); spec(d,(22,40),(138,40))
    for x in range(28,134,15): d.rectangle([x,55,x+7,62],fill=(24,16,10,255),outline=(58,42,26,255))
    d.line([(14,wl),(146,wl)],fill=FOAM+(255,),width=1)
    for mx in (54,98):
        d.line([(mx,4),(mx,34)],fill=WOOD[1]+(255,),width=2)
        band_rect(im,(mx-12,12,mx+12,20),[WHITE,(248,242,228),(255,255,250),(255,255,252),(255,255,254),(255,255,255)])
        band_rect(im,(mx-9,24,mx+9,30),[(210,202,186),(226,219,203),WHITE,(248,242,228),(252,248,236),(255,255,250)])
        spec(d,(mx-11,12),(mx+11,12)); ao(im,(mx-12,20),(mx+12,20),2,70)
    band_rect(im,(74,18,84,34),DARK); spec(d,(75,18),(75,34))
    im=selout(im); d=ImageDraw.Draw(im)
    volsmoke(im,[(82,12,6,0.8),(90,7,7,0.5)])
    water_reflect(im,34,wl,2,150,tint=(70,70,50))
    return im

# ===========================================================================
#  ENEMIGO BLINDADO (acorazado) -> IZQUIERDA   160x94
# ===========================================================================
def draw_enemy_armored(W=160,H=94):
    im,d=newimg(W,H); wl=74
    hull=[(4,46),(16,34),(150,34),(158,46),(154,wl),(8,wl)]
    band(im,hull,MAROON,34,wl); band(im,[(8,wl-8),(-4,wl-2),(4,46)],MAROON,46,wl)
    ao(im,(16,35),(150,35),3,80); spec(d,(18,34),(148,34))
    band_rect(im,(10,48,154,60),[MAROON[0],MAROON[0],MAROON[1],MAROON[2],MAROON[2],MAROON[3]])
    rivets(d,[(x,54) for x in range(18,154,9)],col=(26,12,12),r=1)
    d.line([(14,wl),(154,wl)],fill=FOAM+(255,),width=1)
    band_rect(im,(58,20,94,34),MAROON); ao(im,(58,21),(94,21),3,70)
    shaded_dome(im,(58,10,94,20),MAROON); spec(d,(60,10),(92,10)); rivets(d,[(66,15),(76,12),(86,15)])
    band_rect(im,(28,24,60,29),DARK); glow(im,28,26,5); d.ellipse([24,22,32,31],fill=(18,10,10,255))
    for fx in (108,132):
        band_rect(im,(fx-4,16,fx+4,34),[(18,10,10),(30,18,18),(44,28,28),(58,38,38),(72,50,50),(90,66,66)])
        spec(d,(fx-3,16),(fx-3,34))
    im=selout(im); d=ImageDraw.Draw(im)
    volsmoke(im,[(132,10,7,1.0,(56,42,42)),(140,4,9,0.7,(66,50,50)),(148,-1,8,0.4,(78,60,60))])
    water_reflect(im,34,wl,0,158,tint=(70,46,46))
    return im

# ===========================================================================
#  FUERTE -> cañones a la DERECHA   240x820
# ===========================================================================
def draw_fort(W=240,H=820):
    im,d=newimg(W,H)
    rock=[(0,H),(0,H-110),(60,H-150),(130,H-120),(200,H-150),(W,H-110),(W,H)]
    band(im,rock,[(34,32,26),(48,44,36),(64,58,48),(82,74,60),(102,92,76),(126,114,94)],H-150,H)
    band(im,[(0,56),(W-34,56),(W-34,H-120),(0,H-120)],STONE,40,H-120)
    for y in range(80,H-120,46):
        d.line([(0,y),(W-34,y)],fill=STONE[0]+(150,),width=1)
        off=0 if (y//46)%2==0 else 32
        for x in range(off,W-34,64): d.line([(x,y),(x,min(y+46,H-120))],fill=STONE[0]+(150,),width=1)
    spec(d,(0,56),(W-36,56),SPEC,2)
    for y in range(60,H-130,56):
        band_rect(im,(W-34,y,W-12,y+30),STONE); spec(d,(W-34,y),(W-12,y))
        ao(im,(W-34,y+30),(W-12,y+30),2,80)
    for cy in (220,430,640):
        band_rect(im,(W-58,cy-18,W-30,cy+18),[(24,20,16),(34,28,22),(44,36,28),(54,44,34),(64,52,40),(74,60,46)])
        band_rect(im,(W-34,cy-6,W+10,cy+6),BRASS); spec(d,(W-33,cy-6),(W+6,cy-6))
        glow(im,W+6,cy,6); d.ellipse([W+2,cy-7,W+16,cy+7],fill=BRASS[0]+(255,)); d.ellipse([W+5,cy-4,W+13,cy+4],fill=(26,18,14,255))
    band_rect(im,(14,12,96,58),STONE)
    for x in range(14,97,24): band_rect(im,(x,2,x+14,14),STONE)
    im=selout(im); d=ImageDraw.Draw(im)
    d.line([(108,2),(108,72)],fill=(64,56,44,255),width=3)
    wave_flag(im,110,6,46,14,[RED,WHITE,RED],amp=1.6,waves=1.3)
    return im

# ===========================================================================
#  PROYECTILES
# ===========================================================================
def draw_ball(W=24,H=24):
    im,d=newimg(W,H)
    d.ellipse([2,2,21,21],fill=STEEL[1]+(255,))
    d.ellipse([4,4,19,19],fill=STEEL[2]+(255,))
    d.ellipse([5,4,14,13],fill=STEEL[3]+(255,)); d.ellipse([7,6,11,10],fill=STEEL[4]+(255,))
    specdot(d,8,7,1,(235,244,248)); d.ellipse([12,13,20,20],fill=STEEL[0]+(150,))
    im=selout(im,dark=(6,10,14)); return im

def draw_shell(W=26,H=11):
    im,d=newimg(W,H)
    d.line([(0,5),(6,5)],fill=(255,210,120,140),width=3)
    band_rect(im,(5,3,16,8),BRASS); d.polygon([(16,3),(24,5),(16,8)],fill=BRASS[3]+(255,))
    spec(d,(6,3),(22,4),SPEC,1)
    im=selout(im); return im

# ===========================================================================
#  EXPLOSIONES   96x96
# ===========================================================================
def draw_explosion(frame,S=96):
    im,d=newimg(S,S); cx=cy=S//2
    if frame==0:
        glow(im,cx,cy,18,GLOWO); d.ellipse([cx-16,cy-16,cx+16,cy+16],fill=GLOWO+(255,))
        d.ellipse([cx-10,cy-10,cx+10,cy+10],fill=GLOWY+(255,)); d.ellipse([cx-5,cy-5,cx+5,cy+5],fill=(255,255,246,255))
    elif frame==1:
        glow(im,cx,cy,32,(255,120,30))
        for ang in range(0,360,24):
            r=42; x=cx+int(r*math.cos(math.radians(ang))); y=cy+int(r*math.sin(math.radians(ang)))
            d.line([(cx,cy),(x,y)],fill=(255,150,40,230),width=6)
        d.ellipse([cx-28,cy-28,cx+28,cy+28],fill=(255,130,36,240))
        d.ellipse([cx-18,cy-18,cx+18,cy+18],fill=GLOWO+(255,)); d.ellipse([cx-8,cy-8,cx+8,cy+8],fill=(255,252,236,255))
        for _ in range(12):
            a=random.uniform(0,2*math.pi); r=random.uniform(24,42)
            x=cx+int(r*math.cos(a)); y=cy+int(r*math.sin(a)); d.rectangle([x-2,y-2,x+2,y+2],fill=(40,28,22,255))
    else:
        g=Image.new("RGBA",(S,S),(0,0,0,0)); gd=ImageDraw.Draw(g)
        for _ in range(8):
            a=random.uniform(0,2*math.pi); r=random.uniform(14,34)
            x=cx+int(r*math.cos(a)); y=cy+int(r*math.sin(a)); rr=random.randint(10,19)
            gd.ellipse([x-rr,y-rr,x+rr,y+rr],fill=(122,134,142,86))
        im.alpha_composite(g.filter(ImageFilter.GaussianBlur(2.2)))
        for _ in range(12):
            a=random.uniform(0,2*math.pi); r=random.uniform(12,32)
            x=cx+int(r*math.cos(a)); y=cy+int(r*math.sin(a)); d.ellipse([x-2,y-2,x+2,y+2],fill=(255,150,50,200))
    return im

# ===========================================================================
#  JEFE FINAL: Blindado "Almirante Cochrane" -> IZQUIERDA   200x116
# ===========================================================================
def draw_boss(W=200,H=116):
    im,d=newimg(W,H); wl=92
    BOSS=[(12,16,22),(24,30,38),(40,52,62),(64,80,92),(96,118,132),(146,172,188)]
    hull=[(6,58),(22,44),(180,44),(196,58),(192,wl),(10,wl)]
    band(im,hull,BOSS,44,wl)
    band(im,[(10,wl-10),(-6,wl-2),(6,58)],BOSS,58,wl)
    ao(im,(22,45),(180,45),4,90); spec(d,(24,44),(178,44))
    band_rect(im,(12,60,192,76),[BOSS[0],BOSS[0],BOSS[1],BOSS[2],BOSS[2],BOSS[3]])
    rivets(d,[(x,64) for x in range(20,192,10)],col=(8,10,14),r=1)
    rivets(d,[(x,72) for x in range(24,192,10)],col=(8,10,14),r=1)
    band_rect(im,(12,55,192,59),[(120,30,30),(150,40,40),(180,55,55),(200,70,70),(216,92,92),(230,120,120)])
    d.line([(10,wl),(192,wl)],fill=FOAM+(255,),width=2)
    for tx in (54,104,150):
        band_rect(im,(tx-16,30,tx+16,46),BOSS); ao(im,(tx-16,31),(tx+16,31),3,70)
        shaded_dome(im,(tx-16,20,tx+16,30),BOSS); spec(d,(tx-14,20),(tx+14,20))
        rivets(d,[(tx-8,25),(tx,22),(tx+8,25)])
        for gy in (35,40):
            band_rect(im,(tx-34,gy-1,tx-14,gy+1),[BOSS[1],BOSS[2],BOSS[3]])
            d.ellipse([tx-36,gy-2,tx-31,gy+2],fill=(14,16,20,255))
        glow(im,tx-34,37,3,(255,120,40))
    band_rect(im,(92,8,118,30),BOSS); ao(im,(92,9),(118,9),3,70); spec(d,(93,8),(93,30))
    for wy in (14,20):
        for wx in range(96,116,6): d.rectangle([wx,wy,wx+3,wy+3],fill=(255,196,90,255))
    for fx in (70,128,166):
        band_rect(im,(fx-5,18,fx+5,44),[(10,10,12),(18,18,22),(28,30,36),(40,44,52),(54,60,70),(70,78,90)])
        band_rect(im,(fx-5,20,fx+5,23),BRASS); spec(d,(fx-4,18),(fx-4,44))
    im=selout(im,dark=(4,8,12)); d=ImageDraw.Draw(im)
    d.line([(150,6),(150,30)],fill=(40,50,60,255),width=2)
    wave_flag(im,128,6,22,9,[(40,40,46),(86,86,94),(40,40,46)],amp=1.0,waves=1.3)
    volsmoke(im,[(70,12,8,1.0,(40,42,48)),(128,10,9,1.0,(40,42,48)),(166,8,10,1.0,(40,42,48)),
                 (110,2,12,0.7,(54,58,66)),(150,-3,11,0.5,(60,64,72))])
    water_reflect(im,44,wl,0,196,tint=(40,60,80))
    return im

# ===========================================================================
#  RETRATO: Miguel Grau Seminario (digno, oficial naval del s. XIX) 224x300
# ===========================================================================
def draw_grau(W=224,H=300):
    im,d=newimg(W,H); cx=112
    SKIN=[(116,80,58),(150,108,82),(186,140,108),(214,170,134),(236,202,168)]
    HAIR=[(20,12,8),(40,26,16),(64,44,28),(92,68,46)]
    NAVY=[(8,12,24),(16,22,40),(28,38,62),(44,58,86),(64,82,114)]
    CAPB=[(6,8,16),(12,16,28),(22,28,46),(34,42,64)]
    VIS =[(4,4,6),(10,10,14),(20,20,26),(34,34,42)]
    # uniforme / hombros
    band(im,[(16,300),(16,256),(58,232),(cx,226),(166,232),(208,256),(208,300)],NAVY,226,300)
    d.polygon([(cx,228),(74,256),(94,300),(cx,300)],fill=NAVY[1]+(255,))
    d.polygon([(cx,228),(150,256),(130,300),(cx,300)],fill=NAVY[1]+(255,))
    band(im,[(92,212),(132,212),(134,240),(90,240)],SKIN,208,242)  # cuello
    # cabeza (ovalo de piel recortado)
    mask=Image.new("L",(W,H),0); ImageDraw.Draw(mask).ellipse([54,90,170,226],fill=255)
    tmp=Image.new("RGBA",(W,H),(0,0,0,0)); band(tmp,[(54,90),(170,90),(170,226),(54,226)],SKIN,94,226)
    tmp.putalpha(ImageChops.multiply(tmp.split()[3],mask)); im.alpha_composite(tmp)
    sh=Image.new("RGBA",(W,H),(0,0,0,0)); sd=ImageDraw.Draw(sh)
    sd.ellipse([54,90,88,226],fill=(40,24,16,70)); sd.ellipse([136,90,170,226],fill=(40,24,16,70))
    sh.putalpha(ImageChops.multiply(sh.split()[3],mask)); im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(3)))
    for ex in (56,164): d.ellipse([ex-6,152,ex+9,180],fill=SKIN[1]+(255,))
    d.polygon([(56,152),(66,116),(78,152),(68,182)],fill=HAIR[1]+(255,))   # mechones
    d.polygon([(168,152),(158,116),(146,152),(156,182)],fill=HAIR[1]+(255,))
    # cejas + ojos
    d.line([(80,140),(104,137)],fill=HAIR[0]+(255,),width=3)
    d.line([(120,137),(144,140)],fill=HAIR[0]+(255,),width=3)
    for ox in (92,132):
        d.ellipse([ox-9,144,ox+9,156],fill=(236,230,220,255))
        d.ellipse([ox-4,145,ox+4,155],fill=(58,40,28,255))
        d.ellipse([ox-2,146,ox+2,152],fill=(14,10,8,255)); specdot(d,ox-2,147,1,(245,240,232))
        d.line([(ox-9,143),(ox+9,143)],fill=SKIN[0]+(255,),width=2)
    d.polygon([(112,150),(105,174),(119,174)],fill=SKIN[1]+(255,))   # nariz
    d.line([(112,152),(112,172)],fill=SKIN[3]+(200,),width=1); d.ellipse([103,170,121,180],fill=SKIN[1]+(255,))
    # bigote + barba
    # patillas (conectan con la barba)
    d.polygon([(58,148),(76,148),(82,198),(68,200)],fill=HAIR[1]+(255,))
    d.polygon([(166,148),(148,148),(142,198),(156,200)],fill=HAIR[1]+(255,))
    d.polygon([(92,178),(112,183),(132,178),(136,187),(112,190),(88,187)],fill=HAIR[1]+(255,))  # bigote
    d.polygon([(68,186),(82,208),(100,219),(112,222),(124,219),(142,208),(156,186),(150,202),(130,217),(112,221),(94,217),(74,202)],fill=HAIR[1]+(255,))
    for bx in range(80,148,7): d.line([(bx,192),(bx+2,216)],fill=HAIR[2]+(160,),width=1)
    d.line([(70,188),(108,221)],fill=HAIR[0]+(110,),width=2); d.line([(154,188),(116,221)],fill=HAIR[0]+(110,),width=2)
    d.line([(101,192),(123,192)],fill=(120,60,50,255),width=2)
    # gorra naval
    d.ellipse([58,104,166,130],fill=VIS[1]+(255,)); d.ellipse([64,100,160,122],fill=VIS[2]+(255,))
    spec(d,(72,104),(150,104),(120,120,130),2)
    band(im,[(60,84),(164,84),(162,108),(62,108)],CAPB,84,108)
    band(im,[(54,56),(170,56),(162,88),(62,88)],CAPB,56,88)
    d.ellipse([52,48,172,72],fill=CAPB[2]+(255,)); spec(d,(64,56),(150,56),(70,80,110),2)
    d.line([(108,88),(108,100)],fill=BRASS[3]+(255,),width=2); d.ellipse([104,86,112,94],fill=BRASS[4]+(255,))
    d.arc([99,93,117,105],0,180,fill=BRASS[3]+(255,),width=2); d.line([(64,107),(158,107)],fill=BRASS[2]+(255,),width=2)
    im=selout(im,dark=(6,8,14)); d=ImageDraw.Draw(im)
    for by in range(248,300,15): d.ellipse([cx-3,by,cx+3,by+6],fill=BRASS[3]+(255,)); specdot(d,cx-2,by+1,1)
    for sx in (44,180):
        d.ellipse([sx-14,238,sx+14,254],fill=BRASS[2]+(255,))
        for fx in range(-12,13,4): d.line([(sx+fx,252),(sx+fx,264)],fill=BRASS[3]+(255,),width=2)
    d.line([(90,236),(134,236)],fill=BRASS[2]+(255,),width=3)
    return im

# ===========================================================================
#  NÁUFRAGO (marino en el agua, escena de rescate)   64x56
# ===========================================================================
def draw_castaway(W=64,H=56):
    im,d=newimg(W,H)
    WET=[(140,140,132),(176,176,168),(206,206,198),(234,234,228)]
    SK=[(150,108,82),(186,140,108),(214,170,134)]
    band(im,[(6,40),(50,40),(48,48),(8,48)],WOOD,40,48); spec(d,(8,40),(46,40))
    band(im,[(24,28),(42,28),(40,44),(26,44)],WET,28,44)
    d.ellipse([28,12,40,26],fill=SK[1]+(255,)); d.pieslice([27,9,41,24],180,360,fill=(40,28,18,255))
    d.line([(39,30),(51,12)],fill=WET[1]+(255,),width=4); d.ellipse([47,7,56,16],fill=SK[1]+(255,))
    im=selout(im); d=ImageDraw.Draw(im)
    for fx in range(4,60,9): d.ellipse([fx,44,fx+5,49],fill=FOAM+(190,))
    d.line([(2,46),(62,46)],fill=FOAM+(210,),width=2)
    return im

# ===========================================================================
sprites={"huascar":draw_huascar(),"canon":draw_canon(),"torre":draw_torre(),
    "enemy_light":draw_enemy_light(),"enemy_frigate":draw_enemy_frigate(),
    "enemy_armored":draw_enemy_armored(),"enemy_boss":draw_boss(),"fort":draw_fort(),
    "ball":draw_ball(),"shell":draw_shell(),
    "exp0":draw_explosion(0),"exp1":draw_explosion(1),"exp2":draw_explosion(2),
    "grau":draw_grau(),"castaway":draw_castaway()}

def to_datauri(im):
    buf=io.BytesIO(); im.save(buf,format="PNG")
    return "data:image/png;base64,"+base64.b64encode(buf.getvalue()).decode()

datauris={}
for name,im in sprites.items():
    scale=4 if max(im.size)<=170 else 1
    im.resize((im.width*scale,im.height*scale),Image.NEAREST).save(os.path.join(ASSETS,f"{name}.png"))
    datauris[name]=to_datauri(im)

def build_spritesheet():
    items=[("Huascar (auxiliar)","huascar"),("Canon costero","canon"),("Torre artillada","torre"),
           ("Barco ligero","enemy_light"),("Fragata","enemy_frigate"),("Blindado","enemy_armored"),
           ("JEFE: Cochrane","enemy_boss"),("Bala","ball"),("Proyectil","shell"),
           ("Explosion 1","exp0"),("Explosion 2","exp1"),("Fuerte (Callao)","fort")]
    cols,cell,pad,top=4,236,16,72; rows=(len(items)+cols-1)//cols
    Wd=cols*cell+pad; Hd=top+rows*cell+pad
    sheet=Image.new("RGBA",(Wd,Hd),(10,24,34,255)); sd=ImageDraw.Draw(sheet)
    sd.rectangle([0,0,Wd,58],fill=(199,154,75,255))
    sd.text((20,15),"SPRITESHEET  -  Defensa del Huascar: Oleadas del Pacifico",font=F(DEJ_BOLD,22),fill=(10,24,34))
    lbl=F(DEJ_BOLD,15)
    for i,(label,key) in enumerate(items):
        r,c=divmod(i,cols); x0=pad+c*cell; y0=top+r*cell
        sd.rectangle([x0,y0,x0+cell-pad,y0+cell-pad],outline=(60,74,82),width=2)
        spr=sprites[key]; avail=cell-pad-48; s=min(avail/spr.width,avail/spr.height)
        nw,nh=max(1,int(spr.width*s)),max(1,int(spr.height*s))
        ph=spr.resize((nw,nh),Image.NEAREST if s>=1 else Image.LANCZOS)
        sheet.alpha_composite(ph,(x0+(cell-pad-nw)//2,y0+(cell-pad-nh-22)//2+6))
        sd.text((x0+8,y0+cell-pad-20),label,font=lbl,fill=(236,227,207))
    sheet.convert("RGB").save(os.path.join(ASSETS,"spritesheet.png"))
build_spritesheet()

def build_portada(student="Felipe Valentino Calderón Hurtado"):
    Wd,Hd=1280,720
    im=Image.new("RGB",(Wd,Hd),(11,42,61)); d=ImageDraw.Draw(im,"RGBA")
    for y in range(Hd):
        t=y/Hd
        if t<0.42: tt=t/0.42; c=(int(28+(90-28)*tt),int(60+(120-60)*tt),int(96+(150-96)*tt))
        else: tt=(t-0.42)/0.58; c=(int(20-12*tt),int(80-50*tt),int(110-70*tt))
        d.line([(0,y),(Wd,y)],fill=c)
    d.ellipse([Wd-360,60,Wd-120,300],fill=(255,224,180,40)); d.ellipse([Wd-320,100,Wd-160,260],fill=(255,232,196,60))
    for _ in range(70):
        x=random.randint(0,Wd); y=random.randint(int(Hd*0.45),Hd); w=random.randint(20,90)
        d.line([(x,y),(x+w,y)],fill=(111,182,207,random.randint(20,70)),width=2)
    hu=sprites["huascar"]; hw=760; hh=int(hu.height*hw/hu.width); hu=hu.resize((hw,hh),Image.NEAREST)
    # reflejo del barco en el agua de la portada
    refl=hu.transpose(Image.FLIP_TOP_BOTTOM)
    ra=np.array(refl); ra[...,3]=(ra[...,3]*0.22).astype(np.uint8); refl=Image.fromarray(ra,"RGBA")
    im.paste(refl,(120,330+hh-6),refl)
    im.paste(hu,(120,330),hu)
    d.rectangle([0,0,Wd,10],fill=(212,32,42,255)); d.rectangle([0,10,Wd,16],fill=(199,154,75,255))
    d.text((70,70),"DEFENSA DEL",font=F(POPPINS,78),fill=(236,227,207))
    d.text((70,150),"HUASCAR",font=F(POPPINS,118),fill=(199,154,75))
    d.text((78,278),"Oleadas del Pacifico",font=F(DEJ_SER,46),fill=(236,227,207))
    d.line([(80,340),(620,340)],fill=(199,154,75),width=3)
    d.text((80,352),"Tower Defense  |  Guerra del Pacifico - 1879  |  Combate de Angamos",font=F(DEJ_BOLD,22),fill=(180,200,210))
    d.rounded_rectangle([70,Hd-110,720,Hd-50],10,fill=(10,24,34,210),outline=(199,154,75,255),width=2)
    d.text((90,Hd-98),"Por:",font=F(DEJ_BOLD,24),fill=(199,154,75))
    d.text((150,Hd-100),student,font=F(POPPINS,30),fill=(236,227,207))
    quote='"...combatir hasta el fin."  - Miguel Grau'; qf=F(DEJ_SER,26)
    qw=d.textlength(quote,font=qf); d.text((Wd-30-qw,Hd-66),quote,font=qf,fill=(236,227,207,220))
    im.save(os.path.join(ASSETS,"portada.png"))
build_portada()

with open("/home/claude/assets_b64.json","w") as f: json.dump(datauris,f)
print("Sprites:",len(datauris))
print(f"Peso base64: {sum(len(v) for v in datauris.values())/1024:.1f} KB")
