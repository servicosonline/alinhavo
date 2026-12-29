# Scaffold (privado)
## User Prompt (VERBATIM — gospel)
faça uma pesquisa para descobrir como melhorar o 3D do alinhavo com ruído procedural, mapa de normais, mapa de rugosidade, oclusão de ambiente, HDRI, sombras suaves, reflexo planar, dispersão de luz, partículas, luz volumétrica, desfoque de movimento, correção de cor. quero que o 3D fique incrível, então pesquise essas técnicas para serem aplicadas ao 3d do projeto.
## Run config
vault_tag: threejs-tecido-realismo-prova-8dc321 | query: research/runs/threejs-tecido-realismo-prova-8dc321/query.md | modality: synthesize (com recomendação) | wrapper: nenhum. Relatório em português do Brasil.
## Tier rationale
Light + structured: catálogo de 12 técnicas nomeadas, documentadas em fontes primárias (docs e código do three, artigos), com pergunta limitada de como aplicar num código que já foi lido. Não há disputa de evidências que peça críticos adversariais; a decisão WebGL x WebGPU se resolve com a documentação.
## O que o projeto já tem (lido no código, 28/12/2026)
three 0.187, WebGLRenderer (WebGL2, MSAA, sem EffectComposer), NeutralToneMapping, cena em metros.
- Ruído procedural: trama (weave.ts), mesclado (heather) 40-60 cm, rugas (wrinkles.ts), tudo em CPU para DataTexture 512/256.
- Normais: trama + rugas somadas no shader (soma de inclinações) + sulco da costura e barra (trimMap). Só um normalMap no three.
- Rugosidade: ESCALAR por tecido (0,60 a 0,95). NÃO há roughnessMap nem anti-aliasing especular.
- AO: por vértice nas dobras (foldOcclusion). NÃO há AO de contato nem em tela.
- HDRI: ambientes GERADOS (RoomEnvironment; studioEnvironment com 4 painéis) por PMREM. Sem arquivo HDR.
- Sombras: PCFShadowMap 2048, radius 4; luz de cima 1024 radius 8. NÃO há PCSS/VSM/contato.
- Reflexo planar: não há; chão é ShadowMaterial (estúdio) ou Standard fosco.
- Dispersão: MeshPhysicalMaterial.transmission em viscose/linho/chiffon; sheen. Corpo é pele neutra fosca, sem SSS.
- Partículas, volumétrica, motion blur, correção de cor: não há (além do tone mapping).
Restrições: Pressão/Folga/Fio ficam na luz neutra (cor lida contra legenda); cor do tecido precisa ser fiel (aprovação da cliente); rugas não vão às capturas por padrão; qualidade "leve" no celular; todo quadro por Stage.render(); captura JPEG 900x1200 e vídeo 720x960 pelo MediaRecorder; sem licença GPL; sem arquivo de origem desconhecida; reduzir movimento.
