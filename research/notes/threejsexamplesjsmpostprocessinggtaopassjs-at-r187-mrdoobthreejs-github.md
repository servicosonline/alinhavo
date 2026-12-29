---
title: three.js/examples/jsm/postprocessing/GTAOPass.js at r187 · mrdoob/three.js
  · GitHub
id: threejsexamplesjsmpostprocessinggtaopassjs-at-r187-mrdoobthreejs-github
tags:
- threejs-tecido-realismo-prova-8dc321
- three-js
created: '2026-12-29T01:18:19.583672Z'
updated: '2026-12-29T01:24:35.533533Z'
source: https://github.com/mrdoob/three.js/blob/r187/examples/jsm/postprocessing/GTAOPass.js
source_domain: github.com
fetched_at: '2026-12-29T01:18:19.196806Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: ground_truth
content_type: code
deprecated: false
summary: 'GTAOPass r187: redesenha a cena com MeshNormalMaterial e multiplica a imagem
  final; removido no r188'
---

[Skip to content](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/postprocessing/GTAOPass.js#start-of-content)
You signed in with another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/postprocessing/GTAOPass.js) to refresh your session. You signed out in another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/postprocessing/GTAOPass.js) to refresh your session. You switched accounts on another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/postprocessing/GTAOPass.js) to refresh your session. Dismiss alert
## Collapse file tree
## Files
File does not exist on default branch
Search this repository(forward slash)` forward slash/`
/
# GTAOPass.js
Copy path
More file actions
More file actions
## Latest commit
[GTAOPass: Fix external buffer handling. (](https://github.com/mrdoob/three.js/commit/9bef013fa413bcb0278ff86f155447eb26ef3eda)[#34831](https://github.com/mrdoob/three.js/pull/34831)[)](https://github.com/mrdoob/three.js/commit/9bef013fa413bcb0278ff86f155447eb26ef3eda)
success
Oct 6, 2026
[9bef013](https://github.com/mrdoob/three.js/commit/9bef013fa413bcb0278ff86f155447eb26ef3eda) · Oct 6, 2026
## History
[History](https://github.com/mrdoob/three.js/commits/r187/examples/jsm/postprocessing/GTAOPass.js)
Open commit details
History
735 lines (537 loc) · 19.7 KB
/
# GTAOPass.js
Copy path
## File metadata and controls
  * 

735 lines (537 loc) · 19.7 KB
Copy raw file
Download raw file
Open symbols panel
Edit and raw actions
import { AddEquation, Color, CustomBlending, DataTexture, DepthTexture, DepthStencilFormat, DstAlphaFactor, DstColorFactor, HalfFloatType, MeshNormalMaterial, NearestFilter, NoBlending, RepeatWrapping, RGBAFormat, ShaderMaterial, UniformsUtils, UnsignedByteType, UnsignedInt248Type, WebGLRenderTarget, ZeroFactor } from 'three'; import { Pass, FullScreenQuad } from './Pass.js'; import { generateMagicSquareNoise, GTAOShader, GTAODepthShader, GTAOBlendShader } from '../shaders/GTAOShader.js'; import { generatePdSamplePointInitializer, PoissonDenoiseShader } from '../shaders/PoissonDenoiseShader.js'; import { CopyShader } from '../shaders/CopyShader.js'; import { SimplexNoise } from '../math/SimplexNoise.js'; /** * A pass for an GTAO effect. * * `GTAOPass` provides better quality than {@link SSAOPass} but is also more expensive. * * ```js * const gtaoPass = new GTAOPass( scene, camera, width, height ); * gtaoPass.output = GTAOPass.OUTPUT.Denoise; * composer.addPass( gtaoPass ); * ``` * * @augments Pass * @three_import import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'; */ class GTAOPass extends Pass { /** * Constructs a new GTAO pass. * * @param {Scene} scene - The scene to compute the AO for. * @param {Camera} camera - The camera. * @param {number} [width=512] - The width of the effect. * @param {number} [height=512] - The height of the effect. * @param {Object} [parameters] - The pass parameters. * @param {Object} [aoParameters] - The AO parameters. * @param {Object} [pdParameters] - The denoise parameters. */ constructor( scene, camera, width = 512, height = 512, parameters, aoParameters, pdParameters ) { super(); /** * The width of the effect. * * @type {number} * @default 512 */ this.width = width; /** * The height of the effect. * * @type {number} * @default 512 */ this.height = height; /** * Overwritten to perform a clear operation by default. * * @type {boolean} * @default true */ this.clear = true; /** * The camera. * * @type {Camera} */ this.camera = camera; /** * The scene to render the AO for. * * @type {Scene} */ this.scene = scene; /** * The output configuration. * * @type {number} * @default 0 */ this.output = 0; this._renderGBuffer = true; this._visibilityCache = []; /** * The AO blend intensity. * * @type {number} * @default 1 */ this.blendIntensity = 1.; /** * The number of Poisson Denoise rings. * * @type {number} * @default 2 */ this.pdRings = 2.; /** * The Poisson Denoise radius exponent. * * @type {number} * @default 2 */ this.pdRadiusExponent = 2.; /** * The Poisson Denoise sample count. * * @type {number} * @default 16 */ this.pdSamples = 16; this.gtaoNoiseTexture = generateMagicSquareNoise(); this.pdNoiseTexture = this._generateNoise(); this.gtaoRenderTarget = new WebGLRenderTarget( this.width, this.height, { type: HalfFloatType, depthBuffer: false } ); this.pdRenderTarget = this.gtaoRenderTarget.clone(); this.gtaoMaterial = new ShaderMaterial( { defines: Object.assign( {}, GTAOShader.defines ), uniforms: UniformsUtils.clone( GTAOShader.uniforms ), vertexShader: GTAOShader.vertexShader, fragmentShader: GTAOShader.fragmentShader, blending: NoBlending, depthTest: false, depthWrite: false, } ); this.gtaoMaterial.defines.PERSPECTIVE_CAMERA = this.camera.isPerspectiveCamera ? 1 : 0; this.gtaoMaterial.uniforms.tNoise.value = this.gtaoNoiseTexture; this.gtaoMaterial.uniforms.resolution.value.set( this.width, this.height ); this.gtaoMaterial.uniforms.cameraNear.value = this.camera.near; this.gtaoMaterial.uniforms.cameraFar.value = this.camera.far; this.normalMaterial = new MeshNormalMaterial(); this.normalMaterial.blending = NoBlending; this.pdMaterial = new ShaderMaterial( { defines: Object.assign( {}, PoissonDenoiseShader.defines ), uniforms: UniformsUtils.clone( PoissonDenoiseShader.uniforms ), vertexShader: PoissonDenoiseShader.vertexShader, fragmentShader: PoissonDenoiseShader.fragmentShader, depthTest: false, depthWrite: false, } ); this.pdMaterial.uniforms.tDiffuse.value = this.gtaoRenderTarget.texture; this.pdMaterial.uniforms.tNoise.value = this.pdNoiseTexture; this.pdMaterial.uniforms.resolution.value.set( this.width, this.height ); this.pdMaterial.uniforms.lumaPhi.value = 10; this.pdMaterial.uniforms.depthPhi.value = 2; this.pdMaterial.uniforms.normalPhi.value = 3; this.pdMaterial.uniforms.radius.value = 8; this.depthRenderMaterial = new ShaderMaterial( { defines: Object.assign( {}, GTAODepthShader.defines ), uniforms: UniformsUtils.clone( GTAODepthShader.uniforms ), vertexShader: GTAODepthShader.vertexShader, fragmentShader: GTAODepthShader.fragmentShader, blending: NoBlending } ); this.depthRenderMaterial.uniforms.cameraNear.value = this.camera.near; this.depthRenderMaterial.uniforms.cameraFar.value = this.camera.far; this.copyMaterial = new ShaderMaterial( { uniforms: UniformsUtils.clone( CopyShader.uniforms ), vertexShader: CopyShader.vertexShader, fragmentShader: CopyShader.fragmentShader, transparent: true, depthTest: false, depthWrite: false, blendSrc: DstColorFactor, blendDst: ZeroFactor, blendEquation: AddEquation, blendSrcAlpha: DstAlphaFactor, blendDstAlpha: ZeroFactor, blendEquationAlpha: AddEquation } ); this.blendMaterial = new ShaderMaterial( { uniforms: UniformsUtils.clone( GTAOBlendShader.uniforms ), vertexShader: GTAOBlendShader.vertexShader, fragmentShader: GTAOBlendShader.fragmentShader, transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendSrc: DstColorFactor, blendDst: ZeroFactor, blendEquation: AddEquation, blendSrcAlpha: DstAlphaFactor, blendDstAlpha: ZeroFactor, blendEquationAlpha: AddEquation } ); this._fsQuad = new FullScreenQuad( null ); this._originalClearColor = new Color(); this.setGBuffer( parameters ? parameters.depthTexture : undefined, parameters ? parameters.normalTexture : undefined ); if ( aoParameters !== undefined ) { this.updateGtaoMaterial( aoParameters ); } if ( pdParameters !== undefined ) { this.updatePdMaterial( pdParameters ); } } /** * Sets the size of the pass. * * @param {number} width - The width to set. * @param {number} height - The height to set. */ setSize( width, height ) { this.width = width; this.height = height; this.gtaoRenderTarget.setSize( width, height ); if ( this.normalRenderTarget ) this.normalRenderTarget.setSize( width, height ); this.pdRenderTarget.setSize( width, height ); this.gtaoMaterial.uniforms.resolution.value.set( width, height ); this.gtaoMaterial.uniforms.cameraProjectionMatrix.value.copy( this.camera.projectionMatrix ); this.gtaoMaterial.uniforms.cameraProjectionMatrixInverse.value.copy( this.camera.projectionMatrixInverse ); this.pdMaterial.uniforms.resolution.value.set( width, height ); this.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy( this.camera.projectionMatrixInverse ); } /** * Frees the GPU-related resources allocated by this instance. Call this * method whenever the pass is no longer used in your app. */ dispose() { this.gtaoNoiseTexture.dispose(); this.pdNoiseTexture.dispose(); if ( this.normalRenderTarget ) this.normalRenderTarget.dispose(); this.gtaoRenderTarget.dispose(); this.pdRenderTarget.dispose(); this.normalMaterial.dispose(); this.pdMaterial.dispose(); this.copyMaterial.dispose(); this.depthRenderMaterial.dispose(); this._fsQuad.dispose(); } /** * A texture holding the computed AO. * * @type {Texture} * @readonly */ get gtaoMap() { return this.pdRenderTarget.texture; } /** * Configures the GBuffer of this pass. If no arguments are passed, * the pass creates an internal render target for holding depth * and normal data. External depth and normal data must use separate * textures and remain owned by the caller. * If no normal texture is supplied, normals are reconstructed from depth * for AO and denoising, and the normal output displays black. * * @param {DepthTexture} [depthTexture] - The depth texture. * @param {Texture} [normalTexture] - The normal texture. */ setGBuffer( depthTexture, normalTexture ) { if ( depthTexture !== undefined ) { this.depthTexture = depthTexture; this.normalTexture = normalTexture; this._renderGBuffer = false; } else { if ( this.normalRenderTarget === undefined ) { const depthTexture = new DepthTexture(); depthTexture.format = DepthStencilFormat; depthTexture.type = UnsignedInt248Type; this.normalRenderTarget = new WebGLRenderTarget( this.width, this.height, { minFilter: NearestFilter, magFilter: NearestFilter, type: HalfFloatType, depthTexture: depthTexture } ); } this.depthTexture = this.normalRenderTarget.depthTexture; this.normalTexture = this.normalRenderTarget.texture; this._renderGBuffer = true; } const normalVectorType = ( this.normalTexture ) ? 1 : 0; this.gtaoMaterial.defines.NORMAL_VECTOR_TYPE = normalVectorType; this.gtaoMaterial.needsUpdate = true; this.gtaoMaterial.uniforms.tNormal.value = this.normalTexture; this.gtaoMaterial.uniforms.tDepth.value = this.depthTexture; this.pdMaterial.defines.NORMAL_VECTOR_TYPE = normalVectorType; this.pdMaterial.needsUpdate = true; this.pdMaterial.uniforms.tNormal.value = this.normalTexture; this.pdMaterial.uniforms.tDepth.value = this.depthTexture; this.depthRenderMaterial.uniforms.tDepth.value = this.depthTexture; } /** * Configures the clip box of the GTAO shader with the given AABB. * * @param {?Box3} box - The AABB enclosing the scene that should receive AO. When passing * `null`, to clip box is used. */ setSceneClipBox( box ) { if ( box ) { this.gtaoMaterial.needsUpdate = this.gtaoMaterial.defines.SCENE_CLIP_BOX !== 1; this.gtaoMaterial.defines.SCENE_CLIP_BOX = 1; this.gtaoMaterial.uniforms.sceneBoxMin.value.copy( box.min ); this.gtaoMaterial.uniforms.sceneBoxMax.value.copy( box.max ); } else { this.gtaoMaterial.needsUpdate = this.gtaoMaterial.defines.SCENE_CLIP_BOX === 0; this.gtaoMaterial.defines.SCENE_CLIP_BOX = 0; } } /** * Updates the GTAO material from the given parameter object. * * @param {Object} parameters - The GTAO material parameters. */ updateGtaoMaterial( parameters ) { if ( parameters.radius !== undefined ) { this.gtaoMaterial.uniforms.radius.value = parameters.radius; } if ( parameters.distanceExponent !== undefined ) { this.gtaoMaterial.uniforms.distanceExponent.value = parameters.distanceExponent; } if ( parameters.thickness !== undefined ) { this.gtaoMaterial.uniforms.thickness.value = parameters.thickness; } if ( parameters.distanceFallOff !== undefined ) { this.gtaoMaterial.uniforms.distanceFallOff.value = parameters.distanceFallOff; this.gtaoMaterial.needsUpdate = true; } if ( parameters.scale !== undefined ) { this.gtaoMaterial.uniforms.scale.value = parameters.scale; } if ( parameters.samples !== undefined && parameters.samples !== this.gtaoMaterial.defines.SAMPLES ) { this.gtaoMaterial.defines.SAMPLES = parameters.samples; this.gtaoMaterial.needsUpdate = true; } if ( parameters.screenSpaceRadius !== undefined && ( parameters.screenSpaceRadius ? 1 : 0 ) !== this.gtaoMaterial.defines.SCREEN_SPACE_RADIUS ) { this.gtaoMaterial.defines.SCREEN_SPACE_RADIUS = parameters.screenSpaceRadius ? 1 : 0; this.gtaoMaterial.needsUpdate = true; } } /** * Updates the Denoise material from the given parameter object. * * @param {Object} parameters - The denoise parameters. */ updatePdMaterial( parameters ) { let updateShader = false; if ( parameters.lumaPhi !== undefined ) { this.pdMaterial.uniforms.lumaPhi.value = parameters.lumaPhi; } if ( parameters.depthPhi !== undefined ) { this.pdMaterial.uniforms.depthPhi.value = parameters.depthPhi; } if ( parameters.normalPhi !== undefined ) { this.pdMaterial.uniforms.normalPhi.value = parameters.normalPhi; } if ( parameters.radius !== undefined && parameters.radius !== this.radius ) { this.pdMaterial.uniforms.radius.value = parameters.radius; } if ( parameters.radiusExponent !== undefined && parameters.radiusExponent !== this.pdRadiusExponent ) { this.pdRadiusExponent = parameters.radiusExponent; updateShader = true; } if ( parameters.rings !== undefined && parameters.rings !== this.pdRings ) { this.pdRings = parameters.rings; updateShader = true; } if ( parameters.samples !== undefined && parameters.samples !== this.pdSamples ) { this.pdSamples = parameters.samples; updateShader = true; } if ( updateShader ) { this.pdMaterial.defines.SAMPLES = this.pdSamples; this.pdMaterial.defines.SAMPLE_VECTORS = generatePdSamplePointInitializer( this.pdSamples, this.pdRings, this.pdRadiusExponent ); this.pdMaterial.needsUpdate = true; } } /** * Performs the GTAO pass. * * @param {WebGLRenderer} renderer - The renderer. * @param {WebGLRenderTarget} writeBuffer - The write buffer. This buffer is intended as the rendering * destination for the pass. * @param {WebGLRenderTarget} readBuffer - The read buffer. The pass can access the result from the * previous pass from this buffer. * @param {number} deltaTime - The delta time in seconds. * @param {boolean} maskActive - Whether masking is active or not. */ render( renderer, writeBuffer, readBuffer /*, deltaTime, maskActive */ ) { // render normals and depth (honor only meshes, points and lines do not contribute to AO) if ( this._renderGBuffer ) { this._overrideVisibility(); this._renderOverride( renderer, this.normalMaterial, this.normalRenderTarget, 0x7777ff, 1.0 ); this._restoreVisibility(); } // render AO this.gtaoMaterial.uniforms.cameraNear.value = this.camera.near; this.gtaoMaterial.uniforms.cameraFar.value = this.camera.far; this.gtaoMaterial.uniforms.cameraProjectionMatrix.value.copy( this.camera.projectionMatrix ); this.gtaoMaterial.uniforms.cameraProjectionMatrixInverse.value.copy( this.camera.projectionMatrixInverse ); this.gtaoMaterial.uniforms.cameraWorldMatrix.value.copy( this.camera.matrixWorld ); this._renderPass( renderer, this.gtaoMaterial, this.gtaoRenderTarget, 0xffffff, 1.0 ); // render poisson denoise this.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy( this.camera.projectionMatrixInverse ); this._renderPass( renderer, this.pdMaterial, this.pdRenderTarget, 0xffffff, 1.0 ); // output result to screen switch ( this.output ) { case GTAOPass.OUTPUT.Off: break; case GTAOPass.OUTPUT.Diffuse: this.copyMaterial.uniforms.tDiffuse.value = readBuffer.texture; this.copyMaterial.blending = NoBlending; this._renderPass( renderer, this.copyMaterial, this.renderToScreen ? null : writeBuffer ); break; case GTAOPass.OUTPUT.AO: this.copyMaterial.uniforms.tDiffuse.value = this.gtaoRenderTarget.texture; this.copyMaterial.blending = NoBlending; this._renderPass( renderer, this.copyMaterial, this.renderToScreen ? null : writeBuffer ); break; case GTAOPass.OUTPUT.Denoise: this.copyMaterial.uniforms.tDiffuse.value = this.pdRenderTarget.texture; this.copyMaterial.blending = NoBlending; this._renderPass( renderer, this.copyMaterial, this.renderToScreen ? null : writeBuffer ); break; case GTAOPass.OUTPUT.Depth: this.depthRenderMaterial.uniforms.cameraNear.value = this.camera.near; this.depthRenderMaterial.uniforms.cameraFar.value = this.camera.far; this._renderPass( renderer, this.depthRenderMaterial, this.renderToScreen ? null : writeBuffer ); break; case GTAOPass.OUTPUT.Normal: this.copyMaterial.uniforms.tDiffuse.value = this.normalTexture || null; this.copyMaterial.blending = NoBlending; this._renderPass( renderer, this.copyMaterial, this.renderToScreen ? null : writeBuffer ); break; case GTAOPass.OUTPUT.Default: this.copyMaterial.uniforms.tDiffuse.value = readBuffer.texture; this.copyMaterial.blending = NoBlending; this._renderPass( renderer, this.copyMaterial, this.renderToScreen ? null : writeBuffer ); this.blendMaterial.uniforms.intensity.value = this.blendIntensity; this.blendMaterial.uniforms.tDiffuse.value = this.pdRenderTarget.texture; this._renderPass( renderer, this.blendMaterial, this.renderToScreen ? null : writeBuffer ); break; default: console.warn( 'THREE.GTAOPass: Unknown output type.' ); } } // internals _renderPass( renderer, passMaterial, renderTarget, clearColor, clearAlpha ) { // save original state renderer.getClearColor( this._originalClearColor ); const originalClearAlpha = renderer.getClearAlpha(); const originalAutoClear = renderer.autoClear; renderer.setRenderTarget( renderTarget ); // setup pass state renderer.autoClear = false; if ( ( clearColor !== undefined ) && ( clearColor !== null ) ) { renderer.setClearColor( clearColor ); renderer.setClearAlpha( clearAlpha || 0.0 ); renderer.clear(); } this._fsQuad.material = passMaterial; this._fsQuad.render( renderer ); // restore original state renderer.autoClear = originalAutoClear; renderer.setClearColor( this._originalClearColor ); renderer.setClearAlpha( originalClearAlpha ); } _renderOverride( renderer, overrideMaterial, renderTarget, clearColor, clearAlpha ) { renderer.getClearColor( this._originalClearColor ); const originalClearAlpha = renderer.getClearAlpha(); const originalAutoClear = renderer.autoClear; renderer.setRenderTarget( renderTarget ); renderer.autoClear = false; clearColor = overrideMaterial.clearColor || clearColor; clearAlpha = overrideMaterial.clearAlpha || clearAlpha; if ( ( clearColor !== undefined ) && ( clearColor !== null ) ) { renderer.setClearColor( clearColor ); renderer.setClearAlpha( clearAlpha || 0.0 ); renderer.clear(); } this.scene.overrideMaterial = overrideMaterial; renderer.render( this.scene, this.camera ); this.scene.overrideMaterial = null; renderer.autoClear = originalAutoClear; renderer.setClearColor( this._originalClearColor ); renderer.setClearAlpha( originalClearAlpha ); } _overrideVisibility() { const scene = this.scene; const cache = this._visibilityCache; scene.traverse( function ( object ) { if ( ( object.isPoints || object.isLine || object.isLine2 ) && object.visible ) { object.visible = false; cache.push( object ); } } ); } _restoreVisibility() { const cache = this._visibilityCache; for ( let i = 0; i < cache.length; i ++ ) { cache[ i ].visible = true; } cache.length = 0; } _generateNoise( size = 64 ) { const simplex = new SimplexNoise(); const arraySize = size * size * 4; const data = new Uint8Array( arraySize ); for ( let i = 0; i < size; i ++ ) { for ( let j = 0; j < size; j ++ ) { const x = i; const y = j; data[ ( i * size + j ) * 4 ] = ( simplex.noise( x, y ) * 0.5 + 0.5 ) * 255; data[ ( i * size + j ) * 4 + 1 ] = ( simplex.noise( x + size, y ) * 0.5 + 0.5 ) * 255; data[ ( i * size + j ) * 4 + 2 ] = ( simplex.noise( x, y + size ) * 0.5 + 0.5 ) * 255; data[ ( i * size + j ) * 4 + 3 ] = ( simplex.noise( x + size, y + size ) * 0.5 + 0.5 ) * 255; } } const noiseTexture = new DataTexture( data, size, size, RGBAFormat, UnsignedByteType ); noiseTexture.wrapS = RepeatWrapping; noiseTexture.wrapT = RepeatWrapping; noiseTexture.needsUpdate = true; return noiseTexture; } } GTAOPass.OUTPUT = { 'Off': - 1, 'Default': 0, 'Diffuse': 1, 'Depth': 2, 'Normal': 3, 'AO': 4, 'Denoise': 5, }; export { GTAOPass };
1
2
3
4
5
6
7
8
9
10
11
12
13
14
15
16
17
18
19
20
21
22
23
24
25
26
27
28
29
30
31
32
33
34
35
36
37
38
39
40
41
42
43
44
45
46
47
48
49
50
51
52
53
54
55
56
57
58
59
60
61
62
63
64
65
66
67
68
69
70
71
72
73
74
75
76
77
78
79
80
81
82
83
84
85
86
87
88
89
90
91
92
93
94
95
96
97
98
99
100
101
102
103
104
105
106
107
108
109
110
111
112
113
114
115
116
117
118
119
120
121
122
123
124
125
126
127
128
129
130
131
132
133
134
135
136
137
138
139
140
141
142
143
144
145
146
147
148
149
150
151
152
153
154
155
156
157
158
159
160
161
162
163
164
165
166
167
168
169
170
171
172
173
174
175
176
177
178
179
180
181
182
183
184
185
186
187
188
189
190
191
192
193
194
195
196
197
198
199
200
201
202
203
204
205
206
207
208
209
210
211
212
213
214
215
216
217
218
219
220
221
222
223
224
225
226
227
228
229
230
231
232
233
234
235
236
237
238
239
240
241
242
243
244
245
246
247
248
249
250
251
252
253
254
255
256
257
258
259
260
261
262
263
264
265
266
267
268
269
270
271
272
273
274
275
276
277
278
279
280
281
282
283
284
285
286
287
288
289
290
291
292
293
294
295
296
297
298
299
300
301
302
303
304
305
306
307
308
309
310
311
312
313
314
315
316
317
318
319
320
321
322
323
324
325
326
327
328
329
330
331
332
333
334
335
336
337
338
339
340
341
342
343
344
345
346
347
348
349
350
351
352
353
354
355
356
357
358
359
360
361
362
363
364
365
366
367
368
369
370
371
372
373
374
375
376
377
378
379
380
381
382
383
384
385
386
387
388
389
390
391
392
393
394
395
396
397
398
399
400
401
402
403
404
405
406
407
408
409
410
411
412
413
414
415
416
417
418
419
420
421
422
423
424
425
426
427
428
429
430
431
432
433
434
435
436
437
438
439
440
441
442
443
444
445
446
447
448
449
450
451
452
453
454
455
456
457
458
459
460
461
462
463
464
465
466
467
468
469
470
471
472
473
474
475
476
477
478
479
480
481
482
483
484
485
486
487
488
489
490
491
492
493
494
495
496
497
498
499
500
501
502
503
504
505
506
507
508
509
510
511
512
513
514
515
516
517
518
519
520
521
522
523
524
525
526
527
528
529
530
531
532
533
534
535
536
537
538
539
540
541
542
543
544
545
546
547
548
549
550
551
552
553
554
555
556
557
558
559
560
561
562
563
564
565
566
567
568
569
570
571
572
573
574
575
576
577
578
579
580
581
582
583
584
585
586
587
588
589
590
591
592
593
594
595
596
597
598
599
600
601
602
603
604
605
606
607
608
609
610
611
612
613
614
615
616
617
618
619
620
621
622
623
624
625
626
627
628
629
630
631
632
633
634
635
636
637
638
639
640
641
642
643
644
645
646
647
648
649
650
651
652
653
654
655
656
657
658
659
660
661
662
663
664
665
666
667
668
669
670
671
672
673
674
675
676
677
678
679
680
681
682
683
684
685
686
687
688
689
690
691
692
693
694
695
696
697
698
699
700
701
702
703
704
705
706
707
708
709
710
711
712
713
714
715
716
717
718
719
720
721
722
723
724
725
726
727
728
729
730
731
732
733
734
735
import {
AddEquation,
Color,
CustomBlending,
DataTexture,
DepthTexture,
DepthStencilFormat,
DstAlphaFactor,
DstColorFactor,
HalfFloatType,
MeshNormalMaterial,
NearestFilter,
NoBlending,
RepeatWrapping,
RGBAFormat,
ShaderMaterial,
UniformsUtils,
UnsignedByteType,
UnsignedInt248Type,
WebGLRenderTarget,
ZeroFactor
} from 'three';
import { Pass, FullScreenQuad } from './Pass.js';
import { generateMagicSquareNoise, GTAOShader, GTAODepthShader, GTAOBlendShader } from '../shaders/GTAOShader.js';
import { generatePdSamplePointInitializer, PoissonDenoiseShader } from '../shaders/PoissonDenoiseShader.js';
import { CopyShader } from '../shaders/CopyShader.js';
import { SimplexNoise } from '../math/SimplexNoise.js';
/**
* A pass for an GTAO effect.
* `GTAOPass` provides better quality than {@link SSAOPass} but is also more expensive.
* ```js
* const gtaoPass = new GTAOPass( scene, camera, width, height );
* gtaoPass.output = GTAOPass.OUTPUT.Denoise;
* composer.addPass( gtaoPass );
* ```
* @augments Pass
* @three_import import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
class GTAOPass extends Pass {
* Constructs a new GTAO pass.
* @param {Scene} scene - The scene to compute the AO for.
* @param {Camera} camera - The camera.
* @param {number} [width=512] - The width of the effect.
* @param {number} [height=512] - The height of the effect.
* @param {Object} [parameters] - The pass parameters.
* @param {Object} [aoParameters] - The AO parameters.
* @param {Object} [pdParameters] - The denoise parameters.
constructor( scene, camera, width = 512, height = 512, parameters, aoParameters, pdParameters ) {
super();
* The width of the effect.
* @type {number}
* @default 512
this.width = width;
* The height of the effect.
* @type {number}
* @default 512
this.height = height;
* Overwritten to perform a clear operation by default.
* @type {boolean}
* @default true
this.clear = true;
* The camera.
* @type {Camera}
this.camera = camera;
* The scene to render the AO for.
* @type {Scene}
this.scene = scene;
* The output configuration.
* @type {number}
* @default 0
this.output = 0;
this._renderGBuffer = true;
this._visibilityCache = [];
* The AO blend intensity.
* @type {number}
* @default 1
this.blendIntensity = 1.;
* The number of Poisson Denoise rings.
* @type {number}
* @default 2
this.pdRings = 2.;
* The Poisson Denoise radius exponent.
* @type {number}
* @default 2
this.pdRadiusExponent = 2.;
* The Poisson Denoise sample count.
* @type {number}
* @default 16
this.pdSamples = 16;
this.gtaoNoiseTexture = generateMagicSquareNoise();
this.pdNoiseTexture = this._generateNoise();
this.gtaoRenderTarget = new WebGLRenderTarget( this.width, this.height, { type: HalfFloatType, depthBuffer: false } );
this.pdRenderTarget = this.gtaoRenderTarget.clone();
this.gtaoMaterial = new ShaderMaterial( {
defines: Object.assign( {}, GTAOShader.defines ),
uniforms: UniformsUtils.clone( GTAOShader.uniforms ),
vertexShader: GTAOShader.vertexShader,
fragmentShader: GTAOShader.fragmentShader,
blending: NoBlending,
depthTest: false,
depthWrite: false,
this.gtaoMaterial.defines.PERSPECTIVE_CAMERA = this.camera.isPerspectiveCamera ? 1 : 0;
this.gtaoMaterial.uniforms.tNoise.value = this.gtaoNoiseTexture;
this.gtaoMaterial.uniforms.resolution.value.set( this.width, this.height );
this.gtaoMaterial.uniforms.cameraNear.value = this.camera.near;
this.gtaoMaterial.uniforms.cameraFar.value = this.camera.far;
this.normalMaterial = new MeshNormalMaterial();
this.normalMaterial.blending = NoBlending;
this.pdMaterial = new ShaderMaterial( {
defines: Object.assign( {}, PoissonDenoiseShader.defines ),
uniforms: UniformsUtils.clone( PoissonDenoiseShader.uniforms ),
vertexShader: PoissonDenoiseShader.vertexShader,
fragmentShader: PoissonDenoiseShader.fragmentShader,
depthTest: false,
depthWrite: false,
this.pdMaterial.uniforms.tDiffuse.value = this.gtaoRenderTarget.texture;
this.pdMaterial.uniforms.tNoise.value = this.pdNoiseTexture;
this.pdMaterial.uniforms.resolution.value.set( this.width, this.height );
this.pdMaterial.uniforms.lumaPhi.value = 10;
this.pdMaterial.uniforms.depthPhi.value = 2;
this.pdMaterial.uniforms.normalPhi.value = 3;
this.pdMaterial.uniforms.radius.value = 8;
this.depthRenderMaterial = new ShaderMaterial( {
defines: Object.assign( {}, GTAODepthShader.defines ),
uniforms: UniformsUtils.clone( GTAODepthShader.uniforms ),
vertexShader: GTAODepthShader.vertexShader,
fragmentShader: GTAODepthShader.fragmentShader,
blending: NoBlending
this.depthRenderMaterial.uniforms.cameraNear.value = this.camera.near;
this.depthRenderMaterial.uniforms.cameraFar.value = this.camera.far;
this.copyMaterial = new ShaderMaterial( {
uniforms: UniformsUtils.clone( CopyShader.uniforms ),
vertexShader: CopyShader.vertexShader,
fragmentShader: CopyShader.fragmentShader,
transparent: true,
depthTest: false,
depthWrite: false,
blendSrc: DstColorFactor,
blendDst: ZeroFactor,
blendEquation: AddEquation,
blendSrcAlpha: DstAlphaFactor,
blendDstAlpha: ZeroFactor,
blendEquationAlpha: AddEquation
this.blendMaterial = new ShaderMaterial( {
uniforms: UniformsUtils.clone( GTAOBlendShader.uniforms ),
vertexShader: GTAOBlendShader.vertexShader,
fragmentShader: GTAOBlendShader.fragmentShader,
transparent: true,
depthTest: false,
depthWrite: false,
blending: CustomBlending,
blendSrc: DstColorFactor,
blendDst: ZeroFactor,
blendEquation: AddEquation,
blendSrcAlpha: DstAlphaFactor,
blendDstAlpha: ZeroFactor,
blendEquationAlpha: AddEquation
this._fsQuad = new FullScreenQuad( null );
this._originalClearColor = new Color();
this.setGBuffer( parameters ? parameters.depthTexture : undefined, parameters ? parameters.normalTexture : undefined );
if ( aoParameters !== undefined ) {
this.updateGtaoMaterial( aoParameters );
if ( pdParameters !== undefined ) {
this.updatePdMaterial( pdParameters );
* Sets the size of the pass.
* @param {number} width - The width to set.
* @param {number} height - The height to set.
setSize( width, height ) {
this.width = width;
this.height = height;
this.gtaoRenderTarget.setSize( width, height );
if ( this.normalRenderTarget ) this.normalRenderTarget.setSize( width, height );
this.pdRenderTarget.setSize( width, height );
this.gtaoMaterial.uniforms.resolution.value.set( width, height );
this.gtaoMaterial.uniforms.cameraProjectionMatrix.value.copy( this.camera.projectionMatrix );
this.gtaoMaterial.uniforms.cameraProjectionMatrixInverse.value.copy( this.camera.projectionMatrixInverse );
this.pdMaterial.uniforms.resolution.value.set( width, height );
this.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy( this.camera.projectionMatrixInverse );
* Frees the GPU-related resources allocated by this instance. Call this
* method whenever the pass is no longer used in your app.
dispose() {
this.gtaoNoiseTexture.dispose();
this.pdNoiseTexture.dispose();
if ( this.normalRenderTarget ) this.normalRenderTarget.dispose();
this.gtaoRenderTarget.dispose();
this.pdRenderTarget.dispose();
this.normalMaterial.dispose();
this.pdMaterial.dispose();
this.copyMaterial.dispose();
this.depthRenderMaterial.dispose();
this._fsQuad.dispose();
* A texture holding the computed AO.
* @type {Texture}
* @readonly
get gtaoMap() {
return this.pdRenderTarget.texture;
* Configures the GBuffer of this pass. If no arguments are passed,
* the pass creates an internal render target for holding depth
* and normal data. External depth and normal data must use separate
* textures and remain owned by the caller.
* If no normal texture is supplied, normals are reconstructed from depth
* for AO and denoising, and the normal output displays black.
* @param {DepthTexture} [depthTexture] - The depth texture.
* @param {Texture} [normalTexture] - The normal texture.
setGBuffer( depthTexture, normalTexture ) {
if ( depthTexture !== undefined ) {
this.depthTexture = depthTexture;
this.normalTexture = normalTexture;
this._renderGBuffer = false;
} else {
if ( this.normalRenderTarget === undefined ) {
const depthTexture = new DepthTexture();
depthTexture.format = DepthStencilFormat;
depthTexture.type = UnsignedInt248Type;
this.normalRenderTarget = new WebGLRenderTarget( this.width, this.height, {
minFilter: NearestFilter,
magFilter: NearestFilter,
type: HalfFloatType,
depthTexture: depthTexture
this.depthTexture = this.normalRenderTarget.depthTexture;
this.normalTexture = this.normalRenderTarget.texture;
this._renderGBuffer = true;
const normalVectorType = ( this.normalTexture ) ? 1 : 0;
this.gtaoMaterial.defines.NORMAL_VECTOR_TYPE = normalVectorType;
this.gtaoMaterial.needsUpdate = true;
this.gtaoMaterial.uniforms.tNormal.value = this.normalTexture;
this.gtaoMaterial.uniforms.tDepth.value = this.depthTexture;
this.pdMaterial.defines.NORMAL_VECTOR_TYPE = normalVectorType;
this.pdMaterial.needsUpdate = true;
this.pdMaterial.uniforms.tNormal.value = this.normalTexture;
this.pdMaterial.uniforms.tDepth.value = this.depthTexture;
this.depthRenderMaterial.uniforms.tDepth.value = this.depthTexture;
* Configures the clip box of the GTAO shader with the given AABB.
* @param {?Box3} box - The AABB enclosing the scene that should receive AO. When passing
* `null`, to clip box is used.
setSceneClipBox( box ) {
if ( box ) {
this.gtaoMaterial.needsUpdate = this.gtaoMaterial.defines.SCENE_CLIP_BOX !== 1;
this.gtaoMaterial.defines.SCENE_CLIP_BOX = 1;
this.gtaoMaterial.uniforms.sceneBoxMin.value.copy( box.min );
this.gtaoMaterial.uniforms.sceneBoxMax.value.copy( box.max );
} else {
this.gtaoMaterial.needsUpdate = this.gtaoMaterial.defines.SCENE_CLIP_BOX === 0;
this.gtaoMaterial.defines.SCENE_CLIP_BOX = 0;
* Updates the GTAO material from the given parameter object.
* @param {Object} parameters - The GTAO material parameters.
updateGtaoMaterial( parameters ) {
if ( parameters.radius !== undefined ) {
this.gtaoMaterial.uniforms.radius.value = parameters.radius;
if ( parameters.distanceExponent !== undefined ) {
this.gtaoMaterial.uniforms.distanceExponent.value = parameters.distanceExponent;
if ( parameters.thickness !== undefined ) {
this.gtaoMaterial.uniforms.thickness.value = parameters.thickness;
if ( parameters.distanceFallOff !== undefined ) {
this.gtaoMaterial.uniforms.distanceFallOff.value = parameters.distanceFallOff;
this.gtaoMaterial.needsUpdate = true;
if ( parameters.scale !== undefined ) {
this.gtaoMaterial.uniforms.scale.value = parameters.scale;
if ( parameters.samples !== undefined parameters.samples !== this.gtaoMaterial.defines.SAMPLES ) {
this.gtaoMaterial.defines.SAMPLES = parameters.samples;
this.gtaoMaterial.needsUpdate = true;
if ( parameters.screenSpaceRadius !== undefined && ( parameters.screenSpaceRadius ? 1 : 0 ) !== this.gtaoMaterial.defines.SCREEN_SPACE_RADIUS ) {
this.gtaoMaterial.defines.SCREEN_SPACE_RADIUS = parameters.screenSpaceRadius ? 1 : 0;
this.gtaoMaterial.needsUpdate = true;
* Updates the Denoise material from the given parameter object.
* @param {Object} parameters - The denoise parameters.
updatePdMaterial( parameters ) {
let updateShader = false;
if ( parameters.lumaPhi !== undefined ) {
this.pdMaterial.uniforms.lumaPhi.value = parameters.lumaPhi;
if ( parameters.depthPhi !== undefined ) {
this.pdMaterial.uniforms.depthPhi.value = parameters.depthPhi;
if ( parameters.normalPhi !== undefined ) {
this.pdMaterial.uniforms.normalPhi.value = parameters.normalPhi;
if ( parameters.radius !== undefined parameters.radius !== this.radius ) {
this.pdMaterial.uniforms.radius.value = parameters.radius;
if ( parameters.radiusExponent !== undefined parameters.radiusExponent !== this.pdRadiusExponent ) {
this.pdRadiusExponent = parameters.radiusExponent;
updateShader = true;
if ( parameters.rings !== undefined parameters.rings !== this.pdRings ) {
this.pdRings = parameters.rings;
updateShader = true;
if ( parameters.samples !== undefined parameters.samples !== this.pdSamples ) {
this.pdSamples = parameters.samples;
updateShader = true;
if ( updateShader ) {
this.pdMaterial.defines.SAMPLES = this.pdSamples;
this.pdMaterial.defines.SAMPLE_VECTORS = generatePdSamplePointInitializer( this.pdSamples, this.pdRings, this.pdRadiusExponent );
this.pdMaterial.needsUpdate = true;
* Performs the GTAO pass.
* @param {WebGLRenderer} renderer - The renderer.
* @param {WebGLRenderTarget} writeBuffer - The write buffer. This buffer is intended as the rendering
* destination for the pass.
* @param {WebGLRenderTarget} readBuffer - The read buffer. The pass can access the result from the
* previous pass from this buffer.
* @param {number} deltaTime - The delta time in seconds.
* @param {boolean} maskActive - Whether masking is active or not.
render( renderer, writeBuffer, readBuffer /*, deltaTime, maskActive */ ) {
// render normals and depth (honor only meshes, points and lines do not contribute to AO)
if ( this._renderGBuffer ) {
this._overrideVisibility();
this._renderOverride( renderer, this.normalMaterial, this.normalRenderTarget, 0x7777ff, 1.0 );
this._restoreVisibility();
// render AO
this.gtaoMaterial.uniforms.cameraNear.value = this.camera.near;
this.gtaoMaterial.uniforms.cameraFar.value = this.camera.far;
this.gtaoMaterial.uniforms.cameraProjectionMatrix.value.copy( this.camera.projectionMatrix );
this.gtaoMaterial.uniforms.cameraProjectionMatrixInverse.value.copy( this.camera.projectionMatrixInverse );
this.gtaoMaterial.uniforms.cameraWorldMatrix.value.copy( this.camera.matrixWorld );
this._renderPass( renderer, this.gtaoMaterial, this.gtaoRenderTarget, 0xffffff, 1.0 );
// render poisson denoise
this.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy( this.camera.projectionMatrixInverse );
this._renderPass( renderer, this.pdMaterial, this.pdRenderTarget, 0xffffff, 1.0 );
// output result to screen
switch ( this.output ) {
case GTAOPass.OUTPUT.Off:
break;
case GTAOPass.OUTPUT.Diffuse:
this.copyMaterial.uniforms.tDiffuse.value = readBuffer.texture;
this.copyMaterial.blending = NoBlending;
this._renderPass( renderer, this.copyMaterial, this.renderToScreen ? null : writeBuffer );
break;
case GTAOPass.OUTPUT.AO:
this.copyMaterial.uniforms.tDiffuse.value = this.gtaoRenderTarget.texture;
this.copyMaterial.blending = NoBlending;
this._renderPass( renderer, this.copyMaterial, this.renderToScreen ? null : writeBuffer );
break;
case GTAOPass.OUTPUT.Denoise:
this.copyMaterial.uniforms.tDiffuse.value = this.pdRenderTarget.texture;
this.copyMaterial.blending = NoBlending;
this._renderPass( renderer, this.copyMaterial, this.renderToScreen ? null : writeBuffer );
break;
case GTAOPass.OUTPUT.Depth:
this.depthRenderMaterial.uniforms.cameraNear.value = this.camera.near;
this.depthRenderMaterial.uniforms.cameraFar.value = this.camera.far;
this._renderPass( renderer, this.depthRenderMaterial, this.renderToScreen ? null : writeBuffer );
break;
case GTAOPass.OUTPUT.Normal:
this.copyMaterial.uniforms.tDiffuse.value = this.normalTexture || null;
this.copyMaterial.blending = NoBlending;
this._renderPass( renderer, this.copyMaterial, this.renderToScreen ? null : writeBuffer );
break;
case GTAOPass.OUTPUT.Default:
this.copyMaterial.uniforms.tDiffuse.value = readBuffer.texture;
this.copyMaterial.blending = NoBlending;
this._renderPass( renderer, this.copyMaterial, this.renderToScreen ? null : writeBuffer );
this.blendMaterial.uniforms.intensity.value = this.blendIntensity;
this.blendMaterial.uniforms.tDiffuse.value = this.pdRenderTarget.texture;
this._renderPass( renderer, this.blendMaterial, this.renderToScreen ? null : writeBuffer );
break;
default:
console.warn( 'THREE.GTAOPass: Unknown output type.' );
// internals
_renderPass( renderer, passMaterial, renderTarget, clearColor, clearAlpha ) {
// save original state
renderer.getClearColor( this._originalClearColor );
const originalClearAlpha = renderer.getClearAlpha();
const originalAutoClear = renderer.autoClear;
renderer.setRenderTarget( renderTarget );
// setup pass state
renderer.autoClear = false;
if ( ( clearColor !== undefined ) ( clearColor !== null ) ) {
renderer.setClearColor( clearColor );
renderer.setClearAlpha( clearAlpha || 0.0 );
renderer.clear();
this._fsQuad.material = passMaterial;
this._fsQuad.render( renderer );
// restore original state
renderer.autoClear = originalAutoClear;
renderer.setClearColor( this._originalClearColor );
renderer.setClearAlpha( originalClearAlpha );
_renderOverride( renderer, overrideMaterial, renderTarget, clearColor, clearAlpha ) {
renderer.getClearColor( this._originalClearColor );
const originalClearAlpha = renderer.getClearAlpha();
const originalAutoClear = renderer.autoClear;
renderer.setRenderTarget( renderTarget );
renderer.autoClear = false;
clearColor = overrideMaterial.clearColor || clearColor;
clearAlpha = overrideMaterial.clearAlpha || clearAlpha;
if ( ( clearColor !== undefined ) ( clearColor !== null ) ) {
renderer.setClearColor( clearColor );
renderer.setClearAlpha( clearAlpha || 0.0 );
renderer.clear();
this.scene.overrideMaterial = overrideMaterial;
renderer.render( this.scene, this.camera );
this.scene.overrideMaterial = null;
renderer.autoClear = originalAutoClear;
renderer.setClearColor( this._originalClearColor );
renderer.setClearAlpha( originalClearAlpha );
_overrideVisibility() {
const scene = this.scene;
const cache = this._visibilityCache;
scene.traverse( function ( object ) {
if ( ( object.isPoints || object.isLine || object.isLine2 ) object.visible ) {
object.visible = false;
cache.push( object );
_restoreVisibility() {
const cache = this._visibilityCache;
for ( let i = 0; i cache.length; i ++ ) {
cache[ i ].visible = true;
cache.length = 0;
_generateNoise( size = 64 ) {
const simplex = new SimplexNoise();
const arraySize = size * size * 4;
const data = new Uint8Array( arraySize );
for ( let i = 0; i size; i ++ ) {
for ( let j = 0; j size; j ++ ) {
const x = i;
const y = j;
data[ ( i * size + j ) * 4 ] = ( simplex.noise( x, y ) * 0.5 + 0.5 ) * 255;
data[ ( i * size + j ) * 4 + 1 ] = ( simplex.noise( x + size, y ) * 0.5 + 0.5 ) * 255;
data[ ( i * size + j ) * 4 + 2 ] = ( simplex.noise( x, y + size ) * 0.5 + 0.5 ) * 255;
data[ ( i * size + j ) * 4 + 3 ] = ( simplex.noise( x + size, y + size ) * 0.5 + 0.5 ) * 255;
const noiseTexture = new DataTexture( data, size, size, RGBAFormat, UnsignedByteType );
noiseTexture.wrapS = RepeatWrapping;
noiseTexture.wrapT = RepeatWrapping;
noiseTexture.needsUpdate = true;
return noiseTexture;
GTAOPass.OUTPUT = {
'Off': - 1,
'Default': 0,
'Diffuse': 1,
'Depth': 2,
'Normal': 3,
'AO': 4,
'Denoise': 5,
export { GTAOPass };
You can’t perform that action at this time. 
While the code is focused, press Alt+F1 for a menu of operations.
