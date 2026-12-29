---
title: three.js/src/materials/MeshPhysicalMaterial.js at r187 · mrdoob/three.js ·
  GitHub
id: threejssrcmaterialsmeshphysicalmaterialjs-at-r187-mrdoobthreejs-github
tags:
- threejs-tecido-realismo-prova-8dc321
- translucency
created: '2026-12-29T01:18:00.204038Z'
updated: '2026-12-29T01:19:50.657461Z'
source: https://github.com/mrdoob/three.js/blob/r187/src/materials/MeshPhysicalMaterial.js
source_domain: github.com
fetched_at: '2026-12-29T01:17:59.882874Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: ground_truth
content_type: code
deprecated: false
summary: 'Fonte r187 do MeshPhysicalMaterial: custo maior por pixel, thickness no
  espaco da malha (0 = parede fina), attenuationDistance no espaco do mundo, recomenda
  environment map.'
---

[Skip to content](https://github.com/mrdoob/three.js/blob/r187/src/materials/MeshPhysicalMaterial.js#start-of-content)
You signed in with another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/src/materials/MeshPhysicalMaterial.js) to refresh your session. You signed out in another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/src/materials/MeshPhysicalMaterial.js) to refresh your session. You switched accounts on another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/src/materials/MeshPhysicalMaterial.js) to refresh your session. Dismiss alert
## Collapse file tree
## Files
View file on default branch
Search this repository(forward slash)` forward slash/`
/
# MeshPhysicalMaterial.js
Copy path
More file actions
More file actions
## Latest commit
[MeshPhysicalMaterial: Add iridescence thickness min/max properties. (](https://github.com/mrdoob/three.js/commit/5379d22adcd67db142bb52bdc335a462b07e7b57)[#…](https://github.com/mrdoob/three.js/pull/35039)
Open commit detailssuccess
Oct 16, 2026
[5379d22](https://github.com/mrdoob/three.js/commit/5379d22adcd67db142bb52bdc335a462b07e7b57) · Oct 16, 2026
## History
[History](https://github.com/mrdoob/three.js/commits/r187/src/materials/MeshPhysicalMaterial.js)
Open commit details
History
685 lines (544 loc) · 17.7 KB
/
# MeshPhysicalMaterial.js
Copy path
## File metadata and controls
  * 

685 lines (544 loc) · 17.7 KB
Copy raw file
Download raw file
Open symbols panel
Edit and raw actions
import { Vector2 } from '../math/Vector2.js'; import { MeshStandardMaterial } from './MeshStandardMaterial.js'; import { Color } from '../math/Color.js'; import { clamp } from '../math/MathUtils.js'; import { warnOnce } from '../utils.js'; /** * An extension of the {@link MeshStandardMaterial}, providing more advanced * physically-based rendering properties: * * - Anisotropy: Ability to represent the anisotropic property of materials * as observable with brushed metals. * - Clearcoat: Some materials — like car paints, carbon fiber, and wet surfaces — require * a clear, reflective layer on top of another layer that may be irregular or rough. * Clearcoat approximates this effect, without the need for a separate transparent surface. * - Diffuse roughness: Produces the flatter appearance and enhanced backscattering of * rough diffuse surfaces such as clay, concrete, and unpolished materials. * - Iridescence: Allows to render the effect where hue varies depending on the viewing * angle and illumination angle. This can be seen on soap bubbles, oil films, or on the * wings of many insects. * - Physically-based transparency: One limitation of {@link Material#opacity} is that highly * transparent materials are less reflective. Physically-based transmission provides a more * realistic option for thin, transparent surfaces like glass. * - Advanced reflectivity: More flexible reflectivity for non-metallic materials. * - Retroreflection: Redirects specular light back toward the light source for * safety materials like road markings and reflective tape. * - Sheen: Can be used for representing cloth and fabric materials. * * As a result of these complex shading features, `MeshPhysicalMaterial` has a * higher performance cost, per pixel, than other three.js materials. Most * effects are disabled by default, and add cost as they are enabled. For * best results, always specify an environment map when using this material. * * @augments MeshStandardMaterial * @demo scenes/material-browser.html#MeshPhysicalMaterial */ class MeshPhysicalMaterial extends MeshStandardMaterial { /** * Constructs a new mesh physical material. * * @param {Object} [parameters] - An object with one or more properties * defining the material's appearance. Any property of the material * (including any property from inherited materials) can be passed * in here. Color values can be passed any type of value accepted * by {@link Color#set}. */ constructor( parameters ) { super(); /** * This flag can be used for type testing. * * @type {boolean} * @readonly * @default true */ this.isMeshPhysicalMaterial = true; this.defines = { 'STANDARD': '', 'PHYSICAL': '' }; this.type = 'MeshPhysicalMaterial'; /** * The rotation of the anisotropy in tangent, bitangent space, measured in radians * counter-clockwise from the tangent. When `anisotropyMap` is present, this * property provides additional rotation to the vectors in the texture. * * @type {number} * @default 0 */ this.anisotropyRotation = 0; /** * Red and green channels represent the anisotropy direction in `[-1, 1]` tangent, * bitangent space, to be rotated by `anisotropyRotation`. The blue channel * contains strength as `[0, 1]` to be multiplied by `anisotropy`. * * `anisotropyMap` represents non-color data. Any texture assigned must have * `texture.colorSpace = NoColorSpace` (default). * * @type {?Texture} * @default null */ this.anisotropyMap = null; /** * The red channel of this texture is multiplied against `clearcoat`, * for per-pixel control over a coating's intensity. * * `clearcoatMap` represents non-color data. Any texture assigned must have * `texture.colorSpace = NoColorSpace` (default). * * @type {?Texture} * @default null */ this.clearcoatMap = null; /** * Roughness of the clear coat layer, from `0.0` to `1.0`. * * @type {number} * @default 0 */ this.clearcoatRoughness = 0.0; /** * The green channel of this texture is multiplied against * `clearcoatRoughness`, for per-pixel control over a coating's roughness. * * `clearcoatRoughnessMap` represents non-color data. Any texture assigned must have * `texture.colorSpace = NoColorSpace` (default). * * @type {?Texture} * @default null */ this.clearcoatRoughnessMap = null; /** * How much `clearcoatNormalMap` affects the clear coat layer, from * `(0,0)` to `(1,1)`. * * @type {Vector2} * @default (1,1) */ this.clearcoatNormalScale = new Vector2( 1, 1 ); /** * Can be used to enable independent normals for the clear coat layer. * * `clearcoatNormalMap` represents non-color data. Any texture assigned must have * `texture.colorSpace = NoColorSpace` (default). * * @type {?Texture} * @default null */ this.clearcoatNormalMap = null; /** * The red channel of this texture is multiplied against `diffuseRoughness`, * for per-pixel control over the diffuse roughness. * * `diffuseRoughnessMap` represents non-color data. Any texture assigned must have * `texture.colorSpace = NoColorSpace` (default). * * @type {?Texture} * @default null */ this.diffuseRoughnessMap = null; /** * Index-of-refraction for non-metallic materials, from `1.0` to `2.333`. * * @type {number} * @default 1.5 */ this.ior = 1.5; /** * Degree of reflectivity, from `0.0` to `1.0`. Default is `0.5`, which * corresponds to an index-of-refraction of `1.5`. * * This models the reflectivity of non-metallic materials. It has no effect * when `metalness` is `1.0` * * @name MeshPhysicalMaterial#reflectivity * @type {number} * @default 0.5 */ Object.defineProperty( this, 'reflectivity', { get: function () { return ( clamp( 2.5 * ( this.ior - 1 ) / ( this.ior + 1 ), 0, 1 ) ); }, set: function ( reflectivity ) { this.ior = ( 1 + 0.4 * reflectivity ) / ( 1 - 0.4 * reflectivity ); } } ); /** * The red channel of this texture is multiplied against `iridescence`, for per-pixel * control over iridescence. * * `iridescenceMap` represents non-color data. Any texture assigned must have * `texture.colorSpace = NoColorSpace` (default). * * @type {?Texture} * @default null */ this.iridescenceMap = null; /** * Strength of the iridescence RGB color shift effect, represented by an index-of-refraction. * Between `1.0` to `2.333`. * * @type {number} * @default 1.3 */ this.iridescenceIOR = 1.3; /** * The minimum thickness of the iridescence layer in nanometers. * * @type {number} * @default 100 */ this.iridescenceThicknessMinimum = 100; /** * The maximum thickness of the iridescence layer in nanometers. If no * `iridescenceThicknessMap` is defined, this value is used as the thickness. * * @type {number} * @default 400 */ this.iridescenceThicknessMaximum = 400; /** * A texture that defines the thickness of the iridescence layer, stored in the green channel. * Minimum and maximum values of thickness are defined by `iridescenceThicknessMinimum` and * `iridescenceThicknessMaximum`: * - `0.0` in the green channel will result in thickness equal to `iridescenceThicknessMinimum`. * - `1.0` in the green channel will result in thickness equal to `iridescenceThicknessMaximum`. * - Values in-between will linearly interpolate between both values. * * `iridescenceThicknessMap` represents non-color data. Any texture assigned must have * `texture.colorSpace = NoColorSpace` (default). * * @type {?Texture} * @default null */ this.iridescenceThicknessMap = null; /** * The sheen tint. * * @type {Color} * @default (0,0,0) */ this.sheenColor = new Color( 0x000000 ); /** * The RGB channels of this texture are multiplied against `sheenColor`, for per-pixel control * over sheen tint. * * `sheenColorMap` represents color data, and the texture must be assigned a * {@link Texture#colorSpace}. Most `sheenColorMap` textures set * `texture.colorSpace = SRGBColorSpace`. * * @type {?Texture} * @default null */ this.sheenColorMap = null; /** * Roughness of the sheen layer, from `0.0` to `1.0`. * * @type {number} * @default 1 */ this.sheenRoughness = 1.0; /** * The alpha channel of this texture is multiplied against `sheenRoughness`, for per-pixel control * over sheen roughness. * * `sheenRoughnessMap` represents non-color data. Any texture assigned must have * `texture.colorSpace = NoColorSpace` (default). * * @type {?Texture} * @default null */ this.sheenRoughnessMap = null; /** * The red channel of this texture is multiplied against `transmission`, for per-pixel control over * optical transparency. * * `transmissionMap` represents non-color data. Any texture assigned must have * `texture.colorSpace = NoColorSpace` (default). * * @type {?Texture} * @default null */ this.transmissionMap = null; /** * The thickness of the volume beneath the surface. The value is given in the * coordinate space of the mesh. If the value is `0` the material is * thin-walled. Otherwise the material is a volume boundary. * * @type {number} * @default 0 */ this.thickness = 0; /** * A texture that defines the thickness, stored in the green channel. This will * be multiplied by `thickness`. * * `thicknessMap` represents non-color data. Any texture assigned must have * `texture.colorSpace = NoColorSpace` (default). * * @type {?Texture} * @default null */ this.thicknessMap = null; /** * Density of the medium given as the average distance that light travels in * the medium before interacting with a particle. The value is given in world * space units, and must be greater than zero. * * @type {number} * @default Infinity */ this.attenuationDistance = Infinity; /** * The color that white light turns into due to absorption when reaching the * attenuation distance. * * @type {Color} * @default (1,1,1) */ this.attenuationColor = new Color( 1, 1, 1 ); /** * A float that scales the amount of specular reflection for non-metals only. * When set to zero, the model is effectively Lambertian. From `0.0` to `1.0`. * * @type {number} * @default 1 */ this.specularIntensity = 1.0; /** * The alpha channel of this texture is multiplied against `specularIntensity`, * for per-pixel control over specular intensity. * * `specularIntensityMap` represents non-color data. Any texture assigned must have * `texture.colorSpace = NoColorSpace` (default). * * @type {?Texture} * @default null */ this.specularIntensityMap = null; /** * Tints the specular reflection at normal incidence for non-metals only. * * @type {Color} * @default (1,1,1) */ this.specularColor = new Color( 1, 1, 1 ); /** * The RGB channels of this texture are multiplied against `specularColor`, * for per-pixel control over specular color. * * `specularColorMap` represents color data, and the texture must be assigned a * {@link Texture#colorSpace}. Most `specularColorMap` textures set * `texture.colorSpace = SRGBColorSpace`. * * @type {?Texture} * @default null */ this.specularColorMap = null; this._anisotropy = 0; this._clearcoat = 0; this._diffuseRoughness = 0; this._dispersion = 0; this._iridescence = 0; this._retroreflectivity = 0; this._sheen = 0.0; this._transmission = 0; this.setValues( parameters ); } /** * The anisotropy strength, from `0.0` to `1.0`. * * @type {number} * @default 0 */ get anisotropy() { return this._anisotropy; } set anisotropy( value ) { if ( this._anisotropy > 0 !== value > 0 ) { this.version ++; } this._anisotropy = value; } /** * Represents the intensity of the clear coat layer, from `0.0` to `1.0`. Use * clear coat related properties to enable multilayer materials that have a * thin translucent layer over the base layer. * * @type {number} * @default 0 */ get clearcoat() { return this._clearcoat; } set clearcoat( value ) { if ( this._clearcoat > 0 !== value > 0 ) { this.version ++; } this._clearcoat = value; } /** * Roughness of the diffuse layer, from `0.0` to `1.0`. A value of `0.0` * uses Lambertian diffuse reflection. Values above `0.0` use the EON * energy-preserving rough diffuse model. * * @type {number} * @default 0 */ get diffuseRoughness() { return this._diffuseRoughness; } set diffuseRoughness( value ) { if ( this._diffuseRoughness > 0 !== value > 0 ) { this.version ++; } this._diffuseRoughness = value; } /** * The intensity of the iridescence layer, simulating RGB color shift based on the angle between * the surface and the viewer, from `0.0` to `1.0`. * * @type {number} * @default 0 */ get iridescence() { return this._iridescence; } set iridescence( value ) { if ( this._iridescence > 0 !== value > 0 ) { this.version ++; } this._iridescence = value; } /** * Defines the strength of the angular separation of colors (chromatic aberration) transmitting * through a relatively clear volume. Any value zero or larger is valid, the typical range of * realistic values is `[0, 1]`. This property can be only be used with transmissive objects. * * @type {number} * @default 0 */ get dispersion() { return this._dispersion; } set dispersion( value ) { if ( this._dispersion > 0 !== value > 0 ) { this.version ++; } this._dispersion = value; } /** * The strength of retroreflection, from `0.0` to `1.0`. A value of `1.0` * evaluates the material's microfacet reflection with the view direction * reflected about the surface normal, redirecting the specular lobe back * toward the light source. * * @type {number} * @default 0 */ get retroreflectivity() { return this._retroreflectivity; } set retroreflectivity( value ) { if ( this._retroreflectivity > 0 !== value > 0 ) { this.version ++; } this._retroreflectivity = value; } /** * The intensity of the sheen layer, from `0.0` to `1.0`. * * @type {number} * @default 0 */ get sheen() { return this._sheen; } set sheen( value ) { if ( this._sheen > 0 !== value > 0 ) { this.version ++; } this._sheen = value; } /** * Degree of transmission (or optical transparency), from `0.0` to `1.0`. * * Thin, transparent or semitransparent, plastic or glass materials remain * largely reflective even if they are fully transmissive. The transmission * property can be used to model these materials. * * When transmission is non-zero, `opacity` should be set to `1`. * * @type {number} * @default 0 */ get transmission() { return this._transmission; } set transmission( value ) { if ( this._transmission > 0 !== value > 0 ) { this.version ++; } this._transmission = value; } /** * Array of exactly 2 elements, specifying minimum and maximum thickness of the iridescence layer. * * @deprecated since r187. Use {@link MeshPhysicalMaterial#iridescenceThicknessMinimum} and {@link MeshPhysicalMaterial#iridescenceThicknessMaximum} instead. * @type {Array<number,number>} * @default [100,400] */ get iridescenceThicknessRange() { warnOnce( 'MeshPhysicalMaterial: The "iridescenceThicknessRange" property has been replaced by "iridescenceThicknessMinimum" and "iridescenceThicknessMaximum".' ); // @deprecated r187 return [ this.iridescenceThicknessMinimum, this.iridescenceThicknessMaximum ]; } set iridescenceThicknessRange( value ) { warnOnce( 'MeshPhysicalMaterial: The "iridescenceThicknessRange" property has been replaced by "iridescenceThicknessMinimum" and "iridescenceThicknessMaximum".' ); // @deprecated r187 this.iridescenceThicknessMinimum = value[ 0 ]; this.iridescenceThicknessMaximum = value[ 1 ]; } copy( source ) { super.copy( source ); this.defines = { 'STANDARD': '', 'PHYSICAL': '' }; this.anisotropy = source.anisotropy; this.anisotropyRotation = source.anisotropyRotation; this.anisotropyMap = source.anisotropyMap; this.clearcoat = source.clearcoat; this.clearcoatMap = source.clearcoatMap; this.clearcoatRoughness = source.clearcoatRoughness; this.clearcoatRoughnessMap = source.clearcoatRoughnessMap; this.clearcoatNormalMap = source.clearcoatNormalMap; this.clearcoatNormalScale.copy( source.clearcoatNormalScale ); this.diffuseRoughness = source.diffuseRoughness; this.diffuseRoughnessMap = source.diffuseRoughnessMap; this.dispersion = source.dispersion; this.ior = source.ior; this.iridescence = source.iridescence; this.iridescenceMap = source.iridescenceMap; this.iridescenceIOR = source.iridescenceIOR; this.iridescenceThicknessMinimum = source.iridescenceThicknessMinimum; this.iridescenceThicknessMaximum = source.iridescenceThicknessMaximum; this.iridescenceThicknessMap = source.iridescenceThicknessMap; this.retroreflectivity = source.retroreflectivity; this.sheen = source.sheen; this.sheenColor.copy( source.sheenColor ); this.sheenColorMap = source.sheenColorMap; this.sheenRoughness = source.sheenRoughness; this.sheenRoughnessMap = source.sheenRoughnessMap; this.transmission = source.transmission; this.transmissionMap = source.transmissionMap; this.thickness = source.thickness; this.thicknessMap = source.thicknessMap; this.attenuationDistance = source.attenuationDistance; this.attenuationColor.copy( source.attenuationColor ); this.specularIntensity = source.specularIntensity; this.specularIntensityMap = source.specularIntensityMap; this.specularColor.copy( source.specularColor ); this.specularColorMap = source.specularColorMap; return this; } } export { MeshPhysicalMaterial };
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
import { Vector2 } from '../math/Vector2.js';
import { MeshStandardMaterial } from './MeshStandardMaterial.js';
import { Color } from '../math/Color.js';
import { clamp } from '../math/MathUtils.js';
import { warnOnce } from '../utils.js';
/**
* An extension of the {@link MeshStandardMaterial}, providing more advanced
* physically-based rendering properties:
* - Anisotropy: Ability to represent the anisotropic property of materials
* as observable with brushed metals.
* - Clearcoat: Some materials — like car paints, carbon fiber, and wet surfaces — require
* a clear, reflective layer on top of another layer that may be irregular or rough.
* Clearcoat approximates this effect, without the need for a separate transparent surface.
* - Diffuse roughness: Produces the flatter appearance and enhanced backscattering of
* rough diffuse surfaces such as clay, concrete, and unpolished materials.
* - Iridescence: Allows to render the effect where hue varies depending on the viewing
* angle and illumination angle. This can be seen on soap bubbles, oil films, or on the
* wings of many insects.
* - Physically-based transparency: One limitation of {@link Material#opacity} is that highly
* transparent materials are less reflective. Physically-based transmission provides a more
* realistic option for thin, transparent surfaces like glass.
* - Advanced reflectivity: More flexible reflectivity for non-metallic materials.
* - Retroreflection: Redirects specular light back toward the light source for
* safety materials like road markings and reflective tape.
* - Sheen: Can be used for representing cloth and fabric materials.
* As a result of these complex shading features, `MeshPhysicalMaterial` has a
* higher performance cost, per pixel, than other three.js materials. Most
* effects are disabled by default, and add cost as they are enabled. For
* best results, always specify an environment map when using this material.
* @augments MeshStandardMaterial
* @demo scenes/material-browser.html#MeshPhysicalMaterial
class MeshPhysicalMaterial extends MeshStandardMaterial {
* Constructs a new mesh physical material.
* @param {Object} [parameters] - An object with one or more properties
* defining the material's appearance. Any property of the material
* (including any property from inherited materials) can be passed
* in here. Color values can be passed any type of value accepted
* by {@link Color#set}.
constructor( parameters ) {
super();
* This flag can be used for type testing.
* @type {boolean}
* @readonly
* @default true
this.isMeshPhysicalMaterial = true;
this.defines = {
'STANDARD': '',
'PHYSICAL': ''
this.type = 'MeshPhysicalMaterial';
* The rotation of the anisotropy in tangent, bitangent space, measured in radians
* counter-clockwise from the tangent. When `anisotropyMap` is present, this
* property provides additional rotation to the vectors in the texture.
* @type {number}
* @default 0
this.anisotropyRotation = 0;
* Red and green channels represent the anisotropy direction in `[-1, 1]` tangent,
* bitangent space, to be rotated by `anisotropyRotation`. The blue channel
* contains strength as `[0, 1]` to be multiplied by `anisotropy`.
* `anisotropyMap` represents non-color data. Any texture assigned must have
* `texture.colorSpace = NoColorSpace` (default).
* @type {?Texture}
* @default null
this.anisotropyMap = null;
* The red channel of this texture is multiplied against `clearcoat`,
* for per-pixel control over a coating's intensity.
* `clearcoatMap` represents non-color data. Any texture assigned must have
* `texture.colorSpace = NoColorSpace` (default).
* @type {?Texture}
* @default null
this.clearcoatMap = null;
* Roughness of the clear coat layer, from `0.0` to `1.0`.
* @type {number}
* @default 0
this.clearcoatRoughness = 0.0;
* The green channel of this texture is multiplied against
* `clearcoatRoughness`, for per-pixel control over a coating's roughness.
* `clearcoatRoughnessMap` represents non-color data. Any texture assigned must have
* `texture.colorSpace = NoColorSpace` (default).
* @type {?Texture}
* @default null
this.clearcoatRoughnessMap = null;
* How much `clearcoatNormalMap` affects the clear coat layer, from
* `(0,0)` to `(1,1)`.
* @type {Vector2}
* @default (1,1)
this.clearcoatNormalScale = new Vector2( 1, 1 );
* Can be used to enable independent normals for the clear coat layer.
* `clearcoatNormalMap` represents non-color data. Any texture assigned must have
* `texture.colorSpace = NoColorSpace` (default).
* @type {?Texture}
* @default null
this.clearcoatNormalMap = null;
* The red channel of this texture is multiplied against `diffuseRoughness`,
* for per-pixel control over the diffuse roughness.
* `diffuseRoughnessMap` represents non-color data. Any texture assigned must have
* `texture.colorSpace = NoColorSpace` (default).
* @type {?Texture}
* @default null
this.diffuseRoughnessMap = null;
* Index-of-refraction for non-metallic materials, from `1.0` to `2.333`.
* @type {number}
* @default 1.5
this.ior = 1.5;
* Degree of reflectivity, from `0.0` to `1.0`. Default is `0.5`, which
* corresponds to an index-of-refraction of `1.5`.
* This models the reflectivity of non-metallic materials. It has no effect
* when `metalness` is `1.0`
* @name MeshPhysicalMaterial#reflectivity
* @type {number}
* @default 0.5
Object.defineProperty( this, 'reflectivity', {
get: function () {
return ( clamp( 2.5 * ( this.ior - 1 ) / ( this.ior + 1 ), 0, 1 ) );
set: function ( reflectivity ) {
this.ior = ( 1 + 0.4 * reflectivity ) / ( 1 - 0.4 * reflectivity );
* The red channel of this texture is multiplied against `iridescence`, for per-pixel
* control over iridescence.
* `iridescenceMap` represents non-color data. Any texture assigned must have
* `texture.colorSpace = NoColorSpace` (default).
* @type {?Texture}
* @default null
this.iridescenceMap = null;
* Strength of the iridescence RGB color shift effect, represented by an index-of-refraction.
* Between `1.0` to `2.333`.
* @type {number}
* @default 1.3
this.iridescenceIOR = 1.3;
* The minimum thickness of the iridescence layer in nanometers.
* @type {number}
* @default 100
this.iridescenceThicknessMinimum = 100;
* The maximum thickness of the iridescence layer in nanometers. If no
* `iridescenceThicknessMap` is defined, this value is used as the thickness.
* @type {number}
* @default 400
this.iridescenceThicknessMaximum = 400;
* A texture that defines the thickness of the iridescence layer, stored in the green channel.
* Minimum and maximum values of thickness are defined by `iridescenceThicknessMinimum` and
* `iridescenceThicknessMaximum`:
* - `0.0` in the green channel will result in thickness equal to `iridescenceThicknessMinimum`.
* - `1.0` in the green channel will result in thickness equal to `iridescenceThicknessMaximum`.
* - Values in-between will linearly interpolate between both values.
* `iridescenceThicknessMap` represents non-color data. Any texture assigned must have
* `texture.colorSpace = NoColorSpace` (default).
* @type {?Texture}
* @default null
this.iridescenceThicknessMap = null;
* The sheen tint.
* @type {Color}
* @default (0,0,0)
this.sheenColor = new Color( 0x000000 );
* The RGB channels of this texture are multiplied against `sheenColor`, for per-pixel control
* over sheen tint.
* `sheenColorMap` represents color data, and the texture must be assigned a
* {@link Texture#colorSpace}. Most `sheenColorMap` textures set
* `texture.colorSpace = SRGBColorSpace`.
* @type {?Texture}
* @default null
this.sheenColorMap = null;
* Roughness of the sheen layer, from `0.0` to `1.0`.
* @type {number}
* @default 1
this.sheenRoughness = 1.0;
* The alpha channel of this texture is multiplied against `sheenRoughness`, for per-pixel control
* over sheen roughness.
* `sheenRoughnessMap` represents non-color data. Any texture assigned must have
* `texture.colorSpace = NoColorSpace` (default).
* @type {?Texture}
* @default null
this.sheenRoughnessMap = null;
* The red channel of this texture is multiplied against `transmission`, for per-pixel control over
* optical transparency.
* `transmissionMap` represents non-color data. Any texture assigned must have
* `texture.colorSpace = NoColorSpace` (default).
* @type {?Texture}
* @default null
this.transmissionMap = null;
* The thickness of the volume beneath the surface. The value is given in the
* coordinate space of the mesh. If the value is `0` the material is
* thin-walled. Otherwise the material is a volume boundary.
* @type {number}
* @default 0
this.thickness = 0;
* A texture that defines the thickness, stored in the green channel. This will
* be multiplied by `thickness`.
* `thicknessMap` represents non-color data. Any texture assigned must have
* `texture.colorSpace = NoColorSpace` (default).
* @type {?Texture}
* @default null
this.thicknessMap = null;
* Density of the medium given as the average distance that light travels in
* the medium before interacting with a particle. The value is given in world
* space units, and must be greater than zero.
* @type {number}
* @default Infinity
this.attenuationDistance = Infinity;
* The color that white light turns into due to absorption when reaching the
* attenuation distance.
* @type {Color}
* @default (1,1,1)
this.attenuationColor = new Color( 1, 1, 1 );
* A float that scales the amount of specular reflection for non-metals only.
* When set to zero, the model is effectively Lambertian. From `0.0` to `1.0`.
* @type {number}
* @default 1
this.specularIntensity = 1.0;
* The alpha channel of this texture is multiplied against `specularIntensity`,
* for per-pixel control over specular intensity.
* `specularIntensityMap` represents non-color data. Any texture assigned must have
* `texture.colorSpace = NoColorSpace` (default).
* @type {?Texture}
* @default null
this.specularIntensityMap = null;
* Tints the specular reflection at normal incidence for non-metals only.
* @type {Color}
* @default (1,1,1)
this.specularColor = new Color( 1, 1, 1 );
* The RGB channels of this texture are multiplied against `specularColor`,
* for per-pixel control over specular color.
* `specularColorMap` represents color data, and the texture must be assigned a
* {@link Texture#colorSpace}. Most `specularColorMap` textures set
* `texture.colorSpace = SRGBColorSpace`.
* @type {?Texture}
* @default null
this.specularColorMap = null;
this._anisotropy = 0;
this._clearcoat = 0;
this._diffuseRoughness = 0;
this._dispersion = 0;
this._iridescence = 0;
this._retroreflectivity = 0;
this._sheen = 0.0;
this._transmission = 0;
this.setValues( parameters );
* The anisotropy strength, from `0.0` to `1.0`.
* @type {number}
* @default 0
get anisotropy() {
return this._anisotropy;
set anisotropy( value ) {
if ( this._anisotropy 0 !== value 0 ) {
this.version ++;
this._anisotropy = value;
* Represents the intensity of the clear coat layer, from `0.0` to `1.0`. Use
* clear coat related properties to enable multilayer materials that have a
* thin translucent layer over the base layer.
* @type {number}
* @default 0
get clearcoat() {
return this._clearcoat;
set clearcoat( value ) {
if ( this._clearcoat 0 !== value 0 ) {
this.version ++;
this._clearcoat = value;
* Roughness of the diffuse layer, from `0.0` to `1.0`. A value of `0.0`
* uses Lambertian diffuse reflection. Values above `0.0` use the EON
* energy-preserving rough diffuse model.
* @type {number}
* @default 0
get diffuseRoughness() {
return this._diffuseRoughness;
set diffuseRoughness( value ) {
if ( this._diffuseRoughness 0 !== value 0 ) {
this.version ++;
this._diffuseRoughness = value;
* The intensity of the iridescence layer, simulating RGB color shift based on the angle between
* the surface and the viewer, from `0.0` to `1.0`.
* @type {number}
* @default 0
get iridescence() {
return this._iridescence;
set iridescence( value ) {
if ( this._iridescence 0 !== value 0 ) {
this.version ++;
this._iridescence = value;
* Defines the strength of the angular separation of colors (chromatic aberration) transmitting
* through a relatively clear volume. Any value zero or larger is valid, the typical range of
* realistic values is `[0, 1]`. This property can be only be used with transmissive objects.
* @type {number}
* @default 0
get dispersion() {
return this._dispersion;
set dispersion( value ) {
if ( this._dispersion 0 !== value 0 ) {
this.version ++;
this._dispersion = value;
* The strength of retroreflection, from `0.0` to `1.0`. A value of `1.0`
* evaluates the material's microfacet reflection with the view direction
* reflected about the surface normal, redirecting the specular lobe back
* toward the light source.
* @type {number}
* @default 0
get retroreflectivity() {
return this._retroreflectivity;
set retroreflectivity( value ) {
if ( this._retroreflectivity 0 !== value 0 ) {
this.version ++;
this._retroreflectivity = value;
* The intensity of the sheen layer, from `0.0` to `1.0`.
* @type {number}
* @default 0
get sheen() {
return this._sheen;
set sheen( value ) {
if ( this._sheen 0 !== value 0 ) {
this.version ++;
this._sheen = value;
* Degree of transmission (or optical transparency), from `0.0` to `1.0`.
* Thin, transparent or semitransparent, plastic or glass materials remain
* largely reflective even if they are fully transmissive. The transmission
* property can be used to model these materials.
* When transmission is non-zero, `opacity` should be set to `1`.
* @type {number}
* @default 0
get transmission() {
return this._transmission;
set transmission( value ) {
if ( this._transmission 0 !== value 0 ) {
this.version ++;
this._transmission = value;
* Array of exactly 2 elements, specifying minimum and maximum thickness of the iridescence layer.
* @deprecated since r187. Use {@link MeshPhysicalMaterial#iridescenceThicknessMinimum} and {@link MeshPhysicalMaterial#iridescenceThicknessMaximum} instead.
* @type {Array<number,number>}
* @default [100,400]
get iridescenceThicknessRange() {
warnOnce( 'MeshPhysicalMaterial: The "iridescenceThicknessRange" property has been replaced by "iridescenceThicknessMinimum" and "iridescenceThicknessMaximum".' ); // @deprecated r187
return [ this.iridescenceThicknessMinimum, this.iridescenceThicknessMaximum ];
set iridescenceThicknessRange( value ) {
warnOnce( 'MeshPhysicalMaterial: The "iridescenceThicknessRange" property has been replaced by "iridescenceThicknessMinimum" and "iridescenceThicknessMaximum".' ); // @deprecated r187
this.iridescenceThicknessMinimum = value[ 0 ];
this.iridescenceThicknessMaximum = value[ 1 ];
copy( source ) {
super.copy( source );
this.defines = {
'STANDARD': '',
'PHYSICAL': ''
this.anisotropy = source.anisotropy;
this.anisotropyRotation = source.anisotropyRotation;
this.anisotropyMap = source.anisotropyMap;
this.clearcoat = source.clearcoat;
this.clearcoatMap = source.clearcoatMap;
this.clearcoatRoughness = source.clearcoatRoughness;
this.clearcoatRoughnessMap = source.clearcoatRoughnessMap;
this.clearcoatNormalMap = source.clearcoatNormalMap;
this.clearcoatNormalScale.copy( source.clearcoatNormalScale );
this.diffuseRoughness = source.diffuseRoughness;
this.diffuseRoughnessMap = source.diffuseRoughnessMap;
this.dispersion = source.dispersion;
this.ior = source.ior;
this.iridescence = source.iridescence;
this.iridescenceMap = source.iridescenceMap;
this.iridescenceIOR = source.iridescenceIOR;
this.iridescenceThicknessMinimum = source.iridescenceThicknessMinimum;
this.iridescenceThicknessMaximum = source.iridescenceThicknessMaximum;
this.iridescenceThicknessMap = source.iridescenceThicknessMap;
this.retroreflectivity = source.retroreflectivity;
this.sheen = source.sheen;
this.sheenColor.copy( source.sheenColor );
this.sheenColorMap = source.sheenColorMap;
this.sheenRoughness = source.sheenRoughness;
this.sheenRoughnessMap = source.sheenRoughnessMap;
this.transmission = source.transmission;
this.transmissionMap = source.transmissionMap;
this.thickness = source.thickness;
this.thicknessMap = source.thicknessMap;
this.attenuationDistance = source.attenuationDistance;
this.attenuationColor.copy( source.attenuationColor );
this.specularIntensity = source.specularIntensity;
this.specularIntensityMap = source.specularIntensityMap;
this.specularColor.copy( source.specularColor );
this.specularColorMap = source.specularColorMap;
return this;
export { MeshPhysicalMaterial };
You can’t perform that action at this time. 
While the code is focused, press Alt+F1 for a menu of operations.
