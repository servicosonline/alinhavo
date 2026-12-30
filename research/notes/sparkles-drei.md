---
title: Sparkles - Drei
id: sparkles-drei
tags:
- threejs-tecido-realismo-prova-8dc321
- three-js
created: '2026-12-29T01:16:53.574639Z'
updated: '2026-12-29T01:24:34.683964Z'
source: https://drei.docs.pmnd.rs/staging/sparkles
source_domain: drei.docs.pmnd.rs
fetched_at: '2026-12-29T01:16:48.875371Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: unknown
content_type: unknown
deprecated: false
summary: 'drei Sparkles: parâmetros de partículas brilhantes (count, size, speed,
  opacity, noise); sem medidas'
---

* [staging](https://drei.docs.pmnd.rs/staging/accumulative-shadows)


  * v10.7.9-11-gcde4f6amaster


Floating, glowing particles.

```
Sparkles
  /** Number of particles (default: 100) */
  count?: number
  /** Speed of particles (default: 1) */
  speed?: number | Float32Array
  /** Opacity of particles (default: 1) */
  opacity?: number | Float32Array
  /** Color of particles (default: 100) */
  color?: THREE.ColorRepresentation | Float32Array
  /** Size of particles (default: randomized between 0 and 1) */
  size?: number | Float32Array
  /** The space the particles occupy (default: 1) */
  scale?: number | [number, number, number] | THREE.Vector3
  /** Movement factor (default: 1) */
  noise?: number | [number, number, number] | THREE.Vector3 | Float32Array

```

Custom shaders are allowed. Sparkles will use the following attributes and uniforms:

```
attribute float size;
attribute float speed;
attribute float opacity;
attribute vec3 noise;
attribute vec3 color;

```


```
{ "time": 0, "pixelRatio": 1 }

```

[src/core/Sparkles.tsx](https://github.com/pmndrs/drei/tree/master/src/core/Sparkles.tsx)
[Edit this page](https://github.com/pmndrs/drei/edit/master/docs/staging/sparkles.mdx)
