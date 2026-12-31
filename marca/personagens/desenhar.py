"""Gera um SVG por personagem (positivo, negativo e pequeno, de traço grosso, para menos de 160 px) a partir de tracos.py."""
import numpy as np, os
from tracos import PERSONAGENS
AQUI=os.path.dirname(os.path.abspath(__file__))
def curva(p):
    """Catmull-Rom centrípeta, passo ~2,5."""
    p=np.array(p,float)
    if len(p)==2: 
        n=max(2,int(np.linalg.norm(p[1]-p[0])/2.5)); return p[0]+(p[1]-p[0])*np.linspace(0,1,n)[:,None]
    fechada=np.allclose(p[0],p[-1])
    a=p[-2] if fechada else 2*p[0]-p[1]; b=p[1] if fechada else 2*p[-1]-p[-2]
    q=np.vstack([a,p,b]); out=[]
    for i in range(len(p)-1):
        P=q[i:i+4]; d=np.maximum(np.linalg.norm(np.diff(P,axis=0),axis=1)**.5,1e-6)
        m1=(P[1]-P[0])/d[0]-(P[2]-P[0])/(d[0]+d[1])+(P[2]-P[1])/d[1]
        m2=(P[2]-P[1])/d[1]-(P[3]-P[1])/(d[1]+d[2])+(P[3]-P[2])/d[2]
        m1*=d[1]; m2*=d[1]
        n=max(4,int(d[1]**2/2.5)); t=np.linspace(0,1,n,endpoint=False)[:,None]
        out.append((2*t**3-3*t**2+1)*P[1]+(t**3-2*t**2+t)*m1+(-2*t**3+3*t**2)*P[2]+(t**3-t**2)*m2)
    return np.vstack(out+[p[-1:]])
def trechos(pts):
    r=[[pts[0][:2]]]
    for i,p in enumerate(pts[1:],1):
        r[-1].append(p[:2])
        if len(p)>2 and i<len(pts)-1: r.append([p[:2]])
    return [curva(x) for x in r]
def enxuga(p,tol=.22):
    """Ramer-Douglas-Peucker: tira os pontos que não mudam o desenho (arquivos do app)."""
    fica=np.zeros(len(p),bool); fica[[0,-1]]=True; pilha=[(0,len(p)-1)]
    while pilha:
        i,j=pilha.pop()
        if j-i<2: continue
        v=p[j]-p[i]; w=p[i+1:j]-p[i]; c=np.linalg.norm(v)
        d=np.abs(v[0]*w[:,1]-v[1]*w[:,0])/c if c>1e-6 else np.linalg.norm(w,axis=1)
        k=int(d.argmax())
        if d[k]>tol: k+=i+1; fica[k]=True; pilha+=[(i,k),(k,j)]
    return p[fica]
def f(v): return f'{v:.1f}'.rstrip('0').rstrip('.')
def fita(pts,larg,leve=False):
    ts=trechos(pts); total=sum(np.linalg.norm(np.diff(t,axis=0),axis=1).sum() for t in ts); s0=0; d=''
    pequeno=total<60
    for t in ts:
        s=s0+np.r_[0,np.cumsum(np.linalg.norm(np.diff(t,axis=0),axis=1))]; s0=s[-1]
        ponta=min(46,total*.35); borda=np.minimum(s,total-s)/ponta
        w=larg*(.8 if pequeno else 1)*(.28+.72*np.sin(np.clip(borda,0,1)*np.pi/2))*(1+.14*np.sin(s/83+len(pts)))/2
        g=np.gradient(t,axis=0); g/=np.maximum(np.linalg.norm(g,axis=1),1e-9)[:,None]; n=np.c_[-g[:,1],g[:,0]]
        e,b=t+n*w[:,None],(t-n*w[:,None])[::-1]
        if leve: e,b=enxuga(e),enxuga(b)
        r0,r1=f(w[0]),f(w[-1]); P=lambda a:' '.join(f(x)+' '+f(y) for x,y in a)
        d+=f'M{P(e[:1])}L{P(e[1:])}A{r1} {r1} 0 0 0 {P(b[:1])}L{P(b[1:])}A{r0} {r0} 0 0 0 {P(e[:1])}Z'
    return d
def svg(nome,c,tinta='#1D1B18',linha='#C43A26',larg=5.4):
    esp=' transform="matrix(-1 0 0 1 600 0)"' if c.get('espelha') else ''
    s=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800" role="img" aria-label="{nome}"><g{esp}>'
    s+=f'<path fill="{tinta}" d="{"".join(fita(p,larg) for p in c["tinta"])}{"".join(fita(p,larg*.78) for p in c.get("fino",[]))}"/>'
    for x,y in c.get('pontos',[]): s+=f'<circle cx="{x}" cy="{y}" r="4.6" fill="{tinta}"/>'
    for p in c['linha']:
        q=np.vstack(trechos(p))[::2]
        s+=f'<path fill="none" stroke="{linha}" stroke-width="{larg*1.05:.1f}" stroke-linecap="round" stroke-dasharray="14 15" d="M'+'L'.join(f(x)+' '+f(y) for x,y in q)+'"/>'
    return s+'</g></svg>\n'
# O que o app mostra (apps/web/public/personagens).
NO_APP=['modelista','alfaiate','estilista','tesourinha','garca','gato']
def svg_app(c,larg=8):
    """Traço de 1,6 px a 160 px de altura, recortado no desenho."""
    pts=np.vstack([x for p in c['tinta']+c.get('fino',[])+c['linha'] for x in trechos(p)])
    if c.get('espelha'): pts[:,0]=600-pts[:,0]
    x0,y0=np.floor(pts.min(0)-larg); x1,y1=np.ceil(pts.max(0)+larg); esp=' transform="matrix(-1 0 0 1 600 0)"' if c.get('espelha') else ''
    d=''.join(fita(p,larg,True) for p in c['tinta'])+''.join(fita(p,larg*.78,True) for p in c.get('fino',[]))
    s=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:g} {y0:g} {x1-x0:g} {y1-y0:g}" width="{x1-x0:g}" height="{y1-y0:g}"><g{esp}><path fill="#1D1B18" d="{d}"/>'
    s+=''.join(f'<circle cx="{x}" cy="{y}" r="6" fill="#1D1B18"/>' for x,y in c.get('pontos',[]))
    for p in c['linha']:
        q=enxuga(np.vstack(trechos(p)))
        s+=f'<path fill="none" stroke="#C43A26" stroke-width="{larg}" stroke-linecap="round" stroke-dasharray="16 19" d="M'+'L'.join(f(x)+' '+f(y) for x,y in q)+'"/>'
    return s+'</g></svg>\n'
if __name__=='__main__':
    app=f'{AQUI}/../../apps/web/public/personagens'; os.makedirs(app,exist_ok=True)
    for n in NO_APP: open(f'{app}/{n}.svg','w',encoding='utf-8',newline='\n').write(svg_app(PERSONAGENS[n]))
    for n,c in PERSONAGENS.items():
        open(f'{AQUI}/{n}.svg','w',encoding='utf-8').write(svg(n,c))
        open(f'{AQUI}/{n}-negativo.svg','w',encoding='utf-8').write(svg(n,c,'#F5EFE3'))
        open(f'{AQUI}/{n}-pequeno.svg','w',encoding='utf-8').write(svg(n,c,larg=11))
