"""Logo da Sartelia (marca/README.md, seção 4): a tesourinha em retas de dois ângulos, horizontais e círculos, mais o
nome na Fraunces (peso 600, SOFT 0, opsz 72) já em curvas. Só usa a biblioteca padrão.
Uso, na raiz: python marca/logo/gerar.py && node marca/logo/gerar.mjs
Grava os SVG desta pasta, o icon.svg do app e os caminhos que o app e os PDFs desenham (brand-paths.ts)."""
import os
import re
from math import cos, sin, tan, radians, sqrt, hypot, atan2, asin
TINTA, PAPEL, LINHA = '#1D1B18', '#F5EFE3', '#C43A26'

def dirv(g): return (cos(radians(g)), sin(radians(g)))
def add(p, v, k=1): return (p[0]+v[0]*k, p[1]+v[1]*k)
def cruz(p, d, q, e):
    """Cruzamento das retas p+t·d e q+s·e."""
    det = d[0]*e[1]-d[1]*e[0]
    t = ((q[0]-p[0])*e[1]-(q[1]-p[1])*e[0])/det
    return add(p, d, t)
def f(p): return f'{p[0]:.2f} {p[1]:.2f}'
def L(p): return 'L'+f(p)
def A(r, p, sweep, large=0): return f'A{r:.2f} {r:.2f} 0 {large} {sweep} {f(p)}'

def constroi(a1=55, a2=80, H=(30, 21), Rh=13, Rb=19, dist=22, bico=(4, 27), rg=6, w=11, w2=9, g=3.2,
             y1=90, y2=98, corte1=0, corte2=0, ombro=6, filete=4, volta=100, x2=None):
    d1, d2 = dirv(a1), dirv(a2)
    n = (d1[1], -d1[0])                       # normal do dorso, para fora
    D = add(H, n, Rh)                         # dorso tangente à cabeça
    B = add(add(H, n, Rh-Rb), d1, dist)       # corpo tangente ao mesmo dorso
    # bico: reta de cima tangente à cabeça, a de baixo horizontal
    vx, vy = H[0]-bico[0], H[1]-bico[1]; h = hypot(vx, vy)
    ang = atan2(vy, vx) - asin(Rh/h)
    T = add(bico, (cos(ang), sin(ang)), sqrt(h*h-Rh*Rh))
    # garganta: círculo tangente ao bico e ao corpo
    gy = bico[1]+rg; G = (B[0]-sqrt((Rb+rg)**2-(gy-B[1])**2), gy)
    Gc = add(B, (G[0]-B[0], G[1]-B[1]), Rb/(Rb+rg))
    # pena de cima (= asa): faixa de largura w colada no dorso
    I = add(D, n, -w); K = add(D, n, -w-g)
    c1 = dirv(corte1)
    P1 = cruz(D, d1, (0, y1), (1, 0)); P2 = cruz(P1, c1, I, d1)
    # ombro da asa: arco concêntrico que fecha o vão
    O = add(add(D, n, -w+ombro), d1, dist-4)
    s = (-n[0], -n[1])
    def gira(v, gr):
        c, k = cos(radians(gr)), sin(radians(gr)); return (v[0]*c-v[1]*k, v[0]*k+v[1]*c)
    S1, S2 = add(O, s, ombro), add(O, s, ombro+g)
    e = gira(s, volta); F1, F2 = add(O, e, ombro), add(O, e, ombro+g)
    # pena de baixo: a borda da esquerda nasce no ventre, a da direita no vão
    xb = x2 if x2 else B[0]+Rb*.5
    Q = (xb, B[1]+sqrt(Rb**2-(xb-B[0])**2))   # onde a borda sai do círculo
    n2 = (d2[1], -d2[0]); Q2 = add(Q, n2, w2)
    V = cruz(K, d1, Q2, d2)
    c2 = dirv(corte2)
    R1 = cruz(Q2, d2, (0, y2), (1, 0)); R2 = cruz(R1, c2, Q, d2)
    # filete entre a pena e o ventre: círculo tangente aos dois por fora
    base = add(Q, n2, -filete)                # centro anda nesta reta, a uma distância 'filete' da borda
    bx, by = base[0]-B[0], base[1]-B[1]; b = bx*d2[0]+by*d2[1]; cc = bx*bx+by*by-(Rb+filete)**2
    M = add(base, d2, -b+sqrt(b*b-cc))
    M1 = add(M, n2, filete); M2 = add(B, (M[0]-B[0], M[1]-B[1]), Rb/(Rb+filete))
    d = ('M'+f(bico)+L(T)+A(Rh, D, 1)+L(P1)+L(P2)+L(S1)+A(ombro, F1, 1)+A(g/2, F2, 0)+A(ombro+g, S2, 0)
         +L(V)+L(R1)+L(R2)+L(M1)+A(filete, M2, 0)+A(Rb, Gc, 1)+A(rg, (G[0], bico[1]), 0)+'Z')
    guias = dict(retas1=[D, I, K], retas2=[Q, Q2], cortes=[(P1, c1), (R1, c2)], d1=d1, d2=d2, tang=(bico, T),
                 horizontais=[bico[1], y1, y2], circulos=[(H, Rh), (B, Rb), (G, rg), (O, ombro), (O, ombro+g), (M, filete)])
    return d, guias, dict(H=H, B=B, Rb=Rb, V=V, M=M)

# ---- o desenho escolhido ----
AVE = dict(a1=50, a2=80, H=(30, 20), Rh=12.5, bico=(9.5, 25), rg=5, Rb=17, dist=20, w=9.5, w2=8.5, g=3.2, ombro=5.5,
           y1=80, y2=97, corte1=80, corte2=50)     # cada pena é cortada no ângulo da outra
OLHO, R_OLHO = (28, 19.5), 2.5
PONTO, VAO, FIO = 7.5, 7, 5                        # alinhavo: comprimento entre centros das pontas, vão e espessura
CONTORNO, GUIAS, K = constroi(**AVE)
Y_FIO = K['B'][1] + K['Rb'] + FIO/2 + .9           # a ave pousa nele

def contorno_p():
    """Menos de 32 px: sem asa nem olho, vão da cauda mais aberto."""
    d, _, k = constroi(**(AVE | dict(w=12, w2=11, g=3, bico=(6, 26), rg=5.5, Rh=13.5, Rb=18.5, y1=75, y2=95)))
    p = re.findall(r'[MLAZ][^MLAZ]*', d)
    # tira o recorte da asa: vai da ponta da pena de cima direto para o encontro das penas
    i = p.index(next(x for x in p[3:] if x[0] == 'A')); j = next(n for n in range(i, len(p)) if p[n][0] == 'L')
    return ''.join(p[:i-1] + p[j:]), k

def alinhavo(cor, y=None, w=FIO, xs=(3, 17.5, 32, 88), c=PONTO):
    y = Y_FIO if y is None else y
    return f'<path fill="none" stroke="{cor}" stroke-width="{w}" stroke-linecap="round" d="' + ''.join(f'M{x} {y:.2f}h{c}' for x in xs) + '"/>'
def circ(c, r): return f'M{c[0]-r} {c[1]}a{r} {r} 0 1 0 {2*r} 0a{r} {r} 0 1 0 {-2*r} 0Z'
def simbolo(cor=TINTA, linha=LINHA):
    return f'<path fill="{cor}" fill-rule="evenodd" d="{CONTORNO}{circ(OLHO, R_OLHO)}"/>' + alinhavo(linha)
def simbolo_p(cor=TINTA, linha=LINHA):
    d, k = contorno_p()
    return f'<path fill="{cor}" d="{d}"/>' + alinhavo(linha, k['B'][1]+k['Rb']+6.5, 9, (6, 26), 7)

# O nome, nas coordenadas do logo horizontal: Fraunces (licença OFL) convertida em curvas.
NOME = "M144.58 74.37Q147.73 74.37 149.55 72.75Q151.27 71.12 151.27 68.54Q151.27 66.91 150.51 65.57Q149.74 64.14 147.83 62.99Q145.82 61.94 142.19 60.89Q135.87 59.26 132.33 57.15Q128.79 54.95 127.45 52.18Q126.02 49.41 126.02 45.96Q126.02 39.84 130.23 36.4Q134.44 32.95 142.09 32.95Q145.06 32.95 146.97 33.43Q148.79 34.01 149.93 34.48Q151.08 35.06 151.75 35.06Q152.42 35.06 153.28 34.48Q154.05 34.01 154.91 33.43Q155.67 32.86 156.34 32.86Q156.82 32.86 157.2 33.14Q157.59 33.43 157.78 34.29L160.55 45.39Q160.94 46.35 160.74 47.02Q160.65 47.68 159.98 47.97Q159.31 48.16 158.83 47.97Q158.35 47.68 157.97 47.02Q155.67 42.81 153.19 40.22Q150.8 37.74 148.21 36.68Q145.63 35.54 142.66 35.54Q139.03 35.54 137.02 37.26Q135.11 38.88 135.11 41.66Q135.11 43.38 135.97 44.81Q136.83 46.25 139.12 47.4Q141.42 48.64 145.63 49.69Q151.08 51.03 154.33 53.04Q157.59 55.15 159.02 57.92Q160.46 60.6 160.46 64.23Q160.46 68.06 158.45 70.93Q156.53 73.8 153.19 75.43Q149.74 77.05 145.34 77.05Q142.57 77.05 140.75 76.38Q138.93 75.71 137.79 75.14Q136.64 74.47 135.87 74.47Q135.2 74.47 134.44 75.04Q133.67 75.71 132.81 76.29Q132.05 76.96 131.38 76.96Q130.9 76.96 130.52 76.57Q130.23 76.19 130.04 75.33L128.12 65.38Q127.93 64.14 128.03 63.56Q128.22 62.99 128.79 62.7Q129.37 62.42 129.85 62.8Q130.32 63.09 130.8 63.85Q134.05 69.5 137.59 71.89Q141.04 74.37 144.58 74.37ZM189.53 70.83V70.16L188.76 70.26V41.85Q188.76 38.6 187.23 36.88Q185.7 35.06 182.93 35.06Q180.15 35.06 178.72 36.4Q177.28 37.64 177.28 39.36V43.28Q177.28 45.87 175.56 47.4Q173.74 48.93 170.78 48.93Q168.48 48.93 167.14 47.68Q165.8 46.44 165.8 44.15Q165.8 41.47 167.91 38.88Q170.11 36.3 174.41 34.67Q178.62 32.95 184.84 32.95Q192.88 32.95 196.8 36.3Q200.72 39.55 200.72 45.39V69.21Q200.72 70.64 201.29 71.31Q201.87 71.98 202.73 71.98Q203.69 71.98 204.26 71.5Q204.83 71.03 205.12 70.26Q205.22 69.97 205.41 69.88Q205.6 69.69 205.89 69.69Q206.17 69.69 206.36 69.97Q206.56 70.16 206.56 70.64Q206.56 71.89 205.6 73.32Q204.64 74.85 202.63 75.9Q200.72 76.96 197.56 76.96Q193.64 76.96 191.54 75.33Q189.53 73.7 189.53 70.83ZM163.7 66.72Q163.7 61.27 168.39 58.02Q172.98 54.67 182.16 54.67Q185.03 54.67 187.14 55.24Q189.34 55.72 190.96 56.58L190.29 58.3Q188.67 57.63 187.04 57.15Q185.41 56.77 183.5 56.77Q179.87 56.77 177.86 58.88Q175.85 60.98 175.85 64.81Q175.85 68.54 177.67 70.45Q179.48 72.36 182.35 72.36Q184.55 72.36 186.66 71.41Q188.76 70.36 190.1 68.44L190.87 70.07Q188.57 73.42 184.74 75.23Q180.82 76.96 176.33 76.96Q170.68 76.96 167.14 74.18Q163.7 71.31 163.7 66.72ZM223.99 52.28Q223.99 45.96 225.81 41.66Q227.63 37.35 230.59 35.15Q233.46 32.95 236.72 32.95Q240.73 32.95 242.84 35.25Q244.94 37.64 244.94 41.95Q244.94 45.77 243.32 47.59Q241.69 49.5 239.11 49.5Q236.62 49.5 235.28 48.07Q234.04 46.73 233.94 44.24L233.94 42.61Q233.94 41.18 233.27 40.51Q232.7 39.74 231.26 39.74Q229.73 39.74 228.3 41.08Q226.96 42.52 226 45.29Q225.14 48.07 225.14 52.28ZM224.76 35.15 225.14 47.68V70.74Q225.14 71.6 225.52 72.17Q226 72.65 226.96 72.84L231.17 73.51Q231.93 73.61 232.22 73.99Q232.51 74.28 232.51 74.85Q232.51 75.33 232.13 75.71Q231.74 76 230.98 76H210.03Q209.17 76 208.78 75.71Q208.4 75.33 208.4 74.85Q208.4 74.37 208.69 74.09Q208.98 73.8 209.65 73.61L211.75 73.13Q212.42 72.94 212.8 72.46Q213.09 71.89 213.09 70.93V41.28Q213.09 40.41 212.9 40.13Q212.61 39.74 212.04 39.65L209.26 39.55Q208.78 39.46 208.5 39.17Q208.31 38.88 208.31 38.5Q208.31 38.02 208.59 37.74Q208.88 37.45 209.65 37.16L220.17 34.1Q221.6 33.53 222.18 33.43Q222.85 33.24 223.32 33.24Q223.99 33.24 224.28 33.72Q224.66 34.1 224.76 35.15ZM250.76 37.07 247.79 36.4Q247.12 36.11 246.84 35.82Q246.46 35.54 246.46 35.15Q246.46 34.58 246.93 34.29Q247.32 34.01 247.89 34.01H251.24Q252 34.01 252.48 33.72Q252.96 33.43 253.44 32.76L260.23 24.92Q260.9 24.15 261.47 23.87Q262.05 23.48 262.62 23.48Q263.29 23.48 263.67 23.87Q264.06 24.25 264.06 25.01V64.04Q264.06 67.49 265.4 69.21Q266.64 71.03 269.03 71.03Q270.37 71.03 271.23 70.55Q272.09 70.07 272.67 69.3Q273.34 68.54 273.81 67.77Q274.39 67.01 274.96 66.34Q275.44 66.24 275.73 66.53Q276.01 66.72 275.92 67.49Q275.63 70.26 274.1 72.36Q272.57 74.47 270.08 75.71Q267.5 76.86 264.06 76.86Q258.41 76.86 255.35 74.09Q252.19 71.41 252.19 65.76V38.98Q252.19 38.12 251.91 37.74Q251.53 37.35 250.76 37.07ZM259.66 36.88 259.85 34.01H274.39Q275.06 34.01 275.44 34.2Q275.82 34.48 275.82 35.06Q275.82 35.82 275.06 36.3Q274.2 36.88 272.57 36.88ZM317.88 50.36Q317.88 51.89 317.02 52.75Q316.16 53.62 314.44 53.62H285.93V51.32H304.21Q305.83 51.32 305.83 49.79Q305.83 42.71 303.63 39.27Q301.43 35.73 298.08 35.73Q295.31 35.73 293.2 37.54Q291.2 39.27 290.05 42.71Q288.9 46.15 288.9 51.13Q288.9 60.31 293.01 64.81Q297.03 69.4 303.73 69.4Q308.13 69.4 311.28 67.39Q314.44 65.29 315.49 61.65Q315.97 61.08 316.26 60.79Q316.55 60.6 316.83 60.6Q317.31 60.6 317.6 60.98Q317.79 61.36 317.79 62.03Q317.5 66.24 315.11 69.59Q312.62 73.03 308.41 75.04Q304.3 77.05 299.04 77.05Q292.82 77.05 288.04 74.37Q283.26 71.79 280.58 67.01Q277.9 62.22 277.9 55.82Q277.9 49.12 280.48 43.95Q283.16 38.79 288.04 35.82Q292.92 32.95 299.61 32.95Q305.26 32.95 309.37 35.15Q313.48 37.45 315.68 41.37Q317.88 45.29 317.88 50.36ZM337.25 9.61V70.83Q337.25 71.89 337.53 72.36Q337.92 72.94 338.59 73.13L340.69 73.61Q341.36 73.8 341.65 74.09Q341.84 74.37 341.84 74.85Q341.84 75.33 341.46 75.71Q341.07 76 340.31 76H322.04Q321.27 76 320.89 75.71Q320.51 75.33 320.51 74.85Q320.51 74.37 320.79 74.09Q321.08 73.8 321.75 73.61L323.85 73.13Q324.52 72.94 324.91 72.36Q325.19 71.89 325.19 70.83V15.93Q325.19 15.16 324.91 14.78Q324.71 14.49 324.14 14.39L321.46 14.3Q320.89 14.2 320.6 13.92Q320.41 13.63 320.41 13.25Q320.41 12.77 320.7 12.48Q320.98 12.19 321.75 11.91L332.37 8.56Q333.52 8.08 334.18 7.99Q334.85 7.79 335.33 7.79Q336.29 7.79 336.77 8.27Q337.25 8.85 337.25 9.61ZM360.48 34.96V70.83Q360.48 71.89 360.77 72.36Q361.15 72.94 361.82 73.13L363.93 73.61Q364.5 73.8 364.79 74.09Q365.07 74.37 365.07 74.85Q365.07 75.33 364.69 75.71Q364.31 76 363.54 76H345.27Q344.51 76 344.12 75.71Q343.74 75.33 343.74 74.85Q343.74 74.37 344.03 74.09Q344.22 73.8 344.89 73.61L346.99 73.13Q347.76 72.94 348.05 72.36Q348.43 71.89 348.43 70.83V41.28Q348.43 40.51 348.14 40.13Q347.85 39.84 347.28 39.74L344.6 39.65Q344.12 39.55 343.84 39.27Q343.55 38.98 343.55 38.6Q343.55 38.12 343.93 37.74Q344.22 37.45 344.89 37.26L355.6 33.91Q356.75 33.43 357.42 33.24Q358.09 33.14 358.57 33.14Q359.53 33.14 360 33.62Q360.48 34.1 360.48 34.96ZM353.79 26.64Q350.44 26.64 348.43 24.73Q346.42 22.81 346.42 19.85Q346.42 16.98 348.43 15.06Q350.44 13.15 353.79 13.15Q357.13 13.15 359.24 15.06Q361.25 16.98 361.25 19.85Q361.25 22.81 359.14 24.73Q357.13 26.64 353.79 26.64ZM393.43 70.83V70.16L392.66 70.26V41.85Q392.66 38.6 391.13 36.88Q389.6 35.06 386.83 35.06Q384.05 35.06 382.62 36.4Q381.18 37.64 381.18 39.36V43.28Q381.18 45.87 379.46 47.4Q377.64 48.93 374.68 48.93Q372.38 48.93 371.04 47.68Q369.7 46.44 369.7 44.15Q369.7 41.47 371.81 38.88Q374.01 36.3 378.31 34.67Q382.52 32.95 388.74 32.95Q396.78 32.95 400.7 36.3Q404.62 39.55 404.62 45.39V69.21Q404.62 70.64 405.19 71.31Q405.77 71.98 406.63 71.98Q407.58 71.98 408.16 71.5Q408.73 71.03 409.02 70.26Q409.12 69.97 409.31 69.88Q409.5 69.69 409.78 69.69Q410.07 69.69 410.26 69.97Q410.45 70.16 410.45 70.64Q410.45 71.89 409.5 73.32Q408.54 74.85 406.53 75.9Q404.62 76.96 401.46 76.96Q397.54 76.96 395.44 75.33Q393.43 73.7 393.43 70.83ZM367.6 66.72Q367.6 61.27 372.29 58.02Q376.88 54.67 386.06 54.67Q388.93 54.67 391.04 55.24Q393.24 55.72 394.86 56.58L394.19 58.3Q392.57 57.63 390.94 57.15Q389.31 56.77 387.4 56.77Q383.77 56.77 381.76 58.88Q379.75 60.98 379.75 64.81Q379.75 68.54 381.57 70.45Q383.38 72.36 386.25 72.36Q388.45 72.36 390.56 71.41Q392.66 70.36 394 68.44L394.77 70.07Q392.47 73.42 388.64 75.23Q384.72 76.96 380.23 76.96Q374.58 76.96 371.04 74.18Q367.6 71.31 367.6 66.72Z"
G_AVE = 'translate(4 -1) scale(1.1)'               # a ave dentro do logo horizontal
VB, VB_LOGO = '-1 3 102 102', '4 6 408 103'

def svg(corpo, vb, w, h):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="{w}" height="{h}" role="img" aria-label="Sartelia">{corpo}</svg>\n'
def logo(cor=TINTA, linha=LINHA):
    return svg(f'<g transform="{G_AVE}">{simbolo(cor, linha)}</g><path fill="{cor}" d="{NOME}"/>', VB_LOGO, 816, 206)
def vertical(cor=TINTA, linha=LINHA):
    """O nome centrado embaixo da ave."""
    return svg(f'<g transform="translate(87 -6) scale(1.1)">{simbolo(cor, linha)}</g><path fill="{cor}" transform="translate(-126 102)" d="{NOME}"/>', '-4 0 292 184', 584, 368)
def app(p=False, rx=24):
    a = simbolo_p(PAPEL) if p else simbolo(PAPEL)
    return svg(f'<rect width="100" height="100" rx="{rx}" fill="{TINTA}"/><g transform="translate(13.5 10.5) scale(.72)">{a}</g>', '0 0 100 100', 512, 512)

def construcao():
    """As guias que formam a ave, dos mesmos números do desenho (prancha 5 do manual)."""
    def reta(p, d, a, b): return f'M{f(add(p, d, a))}L{f(add(p, d, b))}'
    d = ''.join(reta(p, GUIAS['d1'], -32, 102) for p in GUIAS['retas1']) + ''.join(reta(p, GUIAS['d2'], -45, 46) for p in GUIAS['retas2'])
    d += ''.join(f'M-4 {y:.2f}H104' for y in (GUIAS['horizontais'][0], Y_FIO)) + ''.join(reta(p, v, -24, 24) for p, v in GUIAS['cortes'])
    a, b = GUIAS['tang']; d += reta(a, (b[0]-a[0], b[1]-a[1]), -.6, 2)
    d += ''.join(circ(c, r) for c, r in GUIAS['circulos'])
    return svg(f'<g opacity=".82">{simbolo()}</g><path fill="none" stroke="#2B5C9B" stroke-width=".45" d="{d}"/>', '-6 -2 112 112', 512, 512)

if __name__ == '__main__':
    AQUI = os.path.dirname(os.path.abspath(__file__)); RAIZ = os.path.dirname(os.path.dirname(AQUI))
    def grava(n, s): open(os.path.join(RAIZ, n), 'w', encoding='utf-8', newline='\n').write(s)
    quad = lambda c: svg(c, VB, 512, 512)
    for n, s in {
        'simbolo': quad(simbolo()), 'simbolo-negativo': quad(simbolo(PAPEL)), 'simbolo-1cor': quad(simbolo(TINTA, TINTA)),
        'simbolo-pequeno': quad(simbolo_p()), 'simbolo-pequeno-negativo': quad(simbolo_p(PAPEL)),
        'horizontal': logo(), 'horizontal-negativo': logo(PAPEL), 'horizontal-1cor': logo(TINTA, TINTA), 'horizontal-vermelho': logo(PAPEL, TINTA),
        'vertical': vertical(), 'vertical-negativo': vertical(PAPEL), 'app': app(), 'app-pequeno': app(True), 'construcao': construcao(),
    }.items(): grava(f'marca/logo/sartelia-{n}.svg', s)
    grava('apps/web/src/app/icon.svg', app(True))
    dp, _ = contorno_p()
    ponto = lambda s: re.search(r' d="([^"]+)"/>$', s).group(1)
    fio, fio_p = ponto(simbolo()), ponto(simbolo_p())
    ts = f'''// Gerado por marca/logo/gerar.py: não edite à mão. O logo em curvas (marca/README.md, seção 4).

/** A tesourinha, na grade do símbolo (viewBox "{VB}"). O olho é um furo, desenhado no sentido contrário. */
export const BIRD = "{CONTORNO}{circ(OLHO, R_OLHO)}";
/** O alinhavo onde ela pousa: traço de ponta redonda, na espessura STITCH_WIDTH. */
export const STITCH = "{fio}";
export const STITCH_WIDTH = {FIO};
/** Abaixo de 32 px: sem asa nem olho, dois pontos mais grossos. */
export const BIRD_SMALL = "{dp}";
export const STITCH_SMALL = "{fio_p}";
export const STITCH_SMALL_WIDTH = 9;
/** "sartelia" em Fraunces (600, SOFT 0, opsz 72), nas coordenadas do logo (viewBox "{VB_LOGO}"). */
export const NAME = "{NOME}";
/** Onde a grade da ave entra no logo: desloca e depois multiplica. */
export const BIRD_IN_LOGO = {{ x: 4, y: -1, scale: 1.1 }};
export const SYMBOL_BOX = "{VB}";
export const LOGO_BOX = "{VB_LOGO}";
'''
    grava('packages/export/src/brand-paths.ts', ts)
