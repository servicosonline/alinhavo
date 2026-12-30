| Atomic item | Search | Lens |
|---|---|---|
| ruído/normais/rugosidade | RNM, Toksvig/LEAN/Tokuyoshi, sheen Estevez-Kulla, CLO normal maps, cloth BRDF | breadth+depth |
| AO | N8AO, GTAO | breadth+depth |
| HDRI | Poly Haven licença, CLO luz | breadth |
| sombras | guia de migração r182+, PCSS, ContactShadows/Accumulative | breadth+depth+adversarial (pixelation r182) |
| reflexo | MeshReflectorMaterial, Reflector | breadth |
| dispersão | thin cloth BRDF, custo da transmissão, KHR diffuse transmission | depth+adversarial (transmission lenta) |
| partículas/volumétrica | good-godrays, Heckel, GPU Gems 3 | breadth |
| motion blur | McGuire, notas 2025 | depth+adversarial |
| cor | PBR Neutral, OutputPass, LUTPass | breadth+adversarial (limites do Neutral) |
| base | WebGPURenderer limites, MSAA + composer | adversarial |
| percepção | Aliaga 2015, SAGE 2026 calça real x CLO | depth |
