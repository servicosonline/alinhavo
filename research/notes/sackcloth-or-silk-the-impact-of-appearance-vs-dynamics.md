---
title: Sackcloth or Silk? The Impact of Appearance vs Dynamics
id: sackcloth-or-silk-the-impact-of-appearance-vs-dynamics
tags:
- threejs-tecido-realismo-prova-8dc321
- fabric-surface
created: '2026-12-29T01:11:37.409548Z'
updated: '2026-12-29T01:15:31.541872Z'
source: https://graphics.unizar.es/papers/Aliaga_SAP2015_LR.pdf
source_domain: graphics.unizar.es
fetched_at: '2026-12-29T01:11:37.409548Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: institutional
content_type: paper
deprecated: false
summary: 'Aliaga et al. (SAP 2015): psychophysics with seven woven fabrics, real vs
  CG video; appearance dominates dynamics in fabric identification except where motion
  is very characteristic (silk); viewing distance had no effect.'
raw_file: raw/sackcloth-or-silk-the-impact-of-appearance-vs-dynamics.pdf
---

Sackcloth or Silk? The Impact of Appearance vs Dynamics
on the Perception of Animated Cloth
Carlos Aliaga1,2
Carol O’Sullivan3
Diego Gutierrez2
Rasmus Tamstorf1
1 Walt Disney Animation Studios
2 Universidad de Zaragoza
3 Disney Research Los Angeles
Figure 1: Different fabrics have both different visual appearance and mechanical properties. We create replicas of several common woven
fabrics, like the cotton or silk shown in the image, covering a wide range of movements in a set of video stimuli. Then, we combine the
appearance of each fabric with the dynamics of the other ones and vice versa, and perform psychophysical experiments to study the relative
importance of appearance and dynamics when perceiving cloth.
Abstract
1
Physical simulation and rendering of cloth is widely used in 3D
2
graphics applications to create realistic and compelling scenes.
3
However, cloth animation can be slow to compute and difﬁcult to
4
specify. In this paper, we present a set of experiments in which we
5
explore some factors that contribute to the perception of cloth, to
6
determine how efﬁciency could be improved without sacriﬁcing re-
7
alism. Using real video footage of several fabrics covering a wide
8
range of visual appearances and dynamic behaviors, and their sim-
9
ulated counterparts, we explore the interplay of visual appearance
10
and dynamics in cloth animation.
11
CR Categories:
12
Keywords: perception,cloth, appearance, dynamics, distance
13
1
Introduction
14
3D animation is becoming more and more sophisticated. With the
15
evolution of rendering algorithms, motion capture techniques and
16
physics simulators, new productions progressively offer more com-
17
plex shots and more stunning visuals.
However, it is often the
18
case that intricately modeled details and complex simulations are
19
employed to create scene elements that may go unnoticed by the
20
viewer, which is not a very efﬁcient use of resources.
21
This leads to the following question, which we aim to investigate
22
in this paper: Do all elements of a simulation need to be phys-
23
ically correct in order to achieve realism? Given the very large
24
space of possible parameters, we focus here on a very common sce-
25
nario where physically-based simulations are employed in current
26
3D application areas: the rendering and animation of photo-realistic
27
cloth. In particular, we analyze the interplay of visual appearance
28
and dynamics and how it affects the viewer. The goal is to analyze
29
when (and if) a simpliﬁed simulation can be used in the presence
30
of a very accurate shader, or vice versa. Do both appearance and
31
dynamics need to be perfectly simulated in order to convey the de-
32
sired impression? Can different strategies be employed depending
33
on the particular types of fabric being depicted?
34
To answer these questions, we ﬁrst captured videos of seven dif-
35
ferent real cloth samples made of different fabrics covering a wide
36
range of visual appearances and dynamic behaviors. We also cre-
37
ated photo-realistic synthetic versions that emulated the real cloth
38
samples as closely as possible. Given these seven ground-truth an-
39
imations, we rendered all possible combinations of appearance and
40
dynamics, yielding a 7x7 stimulus matrix where only the diagonal
41
elements had matching characteristics. We then conducted two per-
42
ceptual experiments, where participants were asked to match these
43
stimuli with the ground-truth ﬁlmed videos, and were also asked to
44
identify which animation had mismatching motion and appearance
45
properties.
46
To our knowledge, this is the ﬁrst effort towards understanding the
47
relative weightings of appearance and dynamics on the perception
48
of photo-realistic animated cloth. Although we focus here on the
49
particular case of cloth simulation, our methodology could be ex-
50
tended to other scenarios. Our results may be useful to guide a
51
better distribution of resources when planning shots involving cloth
52
simulations, or could affect how shot approvals are done. For in-
53
stance, if the perception of a given fabric is strongly inﬂuenced by
54
its visual appearance and less by its dynamics, then viewing the
55
simulation without a reasonable depiction of the ﬁnal shader to be
56
employed, and vice versa, would not be sufﬁcient to predict the ﬁnal
57
result.
58


---

Figure 2: Comparison between the real fabrics and the CG replicas. From left to right: burlap, canvas, denim, linen, cotton, polyester satin
and sheer silk. The images show renders, the insets are close up pictures of the real fabrics in the case of the ﬁrst ﬁve rows. In the case of the
last two fabrics on the right (polyester satin and sheer silk), the weaving pattern is too small to notice at normal viewing distances. Thus, for
polyester satin the inset shows the fabric wrapping a cylinder along the warp and weft directions to show the viewing and lighting dependent
anisotropic highlights. For the sheer silk, the inset shows the real fabric draping the swivel stool.
2
Related Work
59
Perceptually-based computer graphics is an active research ﬁeld.
60
The key idea is to take into account the limits of the human visual
61
system to improve the efﬁciency of realistic image synthesis and
62
animation. We refer the interested reader to the many existing sur-
63
veys and courses (e.g., [O’Sullivan et al. 2004; Bartz et al. 2008;
64
McNamara et al. 2011]), and focus here on appearance and dynam-
65
ics.
66
Appearance
Many approaches focus on generating visually
67
plausible materials. Pellacini et al. [2000], Westlund and Meyer
68
[2001] and Ferwerda et al. [2001] developed psychophysically-
69
based models for gloss perception.
Wills et al.
[2009] per-
70
formed similar experiments to derive a perceptual space of mea-
71
sured BRDFs. Vangorp et al. [2007] evaluated the inﬂuence of
72
shape and illumination on surface gloss perception, showing how
73
objects with smooth bumps provide more cues than simpler ones
74
like spheres.
Other studies include translucency and subsurface
75
scattering [Fleming and B¨ulthoff 2005; Gkioulekas et al. 2013], or
76
surface texture and reﬂectance [Dana et al. 1999; Filip et al. 2008;
77
Jarabo et al. 2014] . Fleming and colleagues [2001; 2003] con-
78
ducted reﬂectance matching experiments to demonstrate that peo-
79
ple can recognize material properties more accurately under natural
80
illumination than under artiﬁcial lights. Other examples focus on
81
perceptually guided global illumination [Myszkowski 2002; Stokes
82
et al. 2004]. Ramanarayanan and colleagues [2007; 2008] evaluated
83
the effects of changes in environment lighting over different shapes
84
and materials. Through several transformations in the illumination
85
maps, such as warping or blurring, they found that many objects
86
had the same appearance (they are visually equivalent) when illu-
87
minated by both transformed and original maps. Similar studies
88
evaluated the effect of approximations in illumination on the per-
89
ception of complex animated scenes [Jarabo et al. 2012] or materi-
90
als [Kˇriv´anek et al. 2010].
91
Dynamics
Some studies have evaluated the effects of degrad-
92
ing or distorting physically-based simulations on the perceived
93
plausibility of animations, e.g., [O’Sullivan et al. 2003; Yeh et al.
94
2009; Han et al. 2013]. Similar studies have also been conducted
95
in the context of cartoons [Garcia et al. 2008].
Other works
96
focus on collisions; O’Sullivan et al.
[1999] developed a model
97
of collision perception for real-time animation, while Dingliana
98
and O’Sullivan [2000; 2001] examined the perception of detail
99
simpliﬁcations for LOD rigid-body physically-based animation.
100
Some other works evaluate the perception of dynamics on animated
101
characters. Reitsma et al. [2003] studied the visual tolerance of
102
ballistic motion for character animation, ﬁnding that horizontal
103
velocity errors are more detectable than vertical.
Vicovaro et
104
al. [2012] evaluated the plausibility of altered throwing motions.
105
Finally, Hoyet et al. [2012] conducted several phsycophysical
106
experiments to measure the perceived realism of pushing interac-
107
tions, evaluating the inﬂuence of timing errors or force mismatches.
108
109
Two previous studies are relevant to our work.
McDonnell et
110
al. [2006] evaluated the perceptual impact of different geomet-
111
ric and image-based LOD representations of animated cloth, and
112
guidelines for developing crowd systems with realistic clothed hu-
113
mans were presented. Most recently, Sigal et al. [2015] developed a
114
perceptual control space for cloth dynamics, mapping the complex
115
parameters from any physical simulator to a few intuitive and mean-
116
ingful parameters learned from a set of perceptual experiments.
117
3
Stimuli Creation
118
In order to cover a reasonable range of different fabric appearances
119
and dynamics, we chose seven commonly used woven cloths.
120
In approximate order of more to less stiff, the selected fabrics
121
are:
Burlap (also commonly known as Sackcloth), Canvas,
122
Denim, Linen, Cotton, Polyester satin and sheer Silk.
We
123
acquired real samples of all of them, cut into squares of 1x1
124
meters. They all are of roughly the same albedo, in order to avoid
125
color being a confounding factor for the experiments (see Figure 2).
126
127
Figure 3: Lighting studio setup for capturing the video footage of
the real cloth samples, from bottom and side views.
We then recorded videos of all the fabrics in a studio with diffuse
128
black walls, ﬂoor, and roof, using two spot lights placed at about 45
129
degrees from the focal plane (Figure 3). Every piece of cloth was
130
recorded while draping over a ﬂat swivel stool which then spins,
131
in order to show as many mechanical and dynamic properties of
132
the fabric as possible (e.g., shape of the folds, angle of swing).
133
View-dependent appearance features for each fabric are also visible
134
in this way.
We ensured that the movement was as similar as
135
possible for each fabric.
136
137
To create computer generated replicas of the reference fabrics, we
138
needed to emulate both the appearance and the dynamics. Note that
139


---

appearance refers to the spatially varying reﬂected radiance of the
140
cloths, which depends on several factors such as the texture pat-
141
tern or the optical properties of the fabrics (e.g.: albedo or surface
142
scattering). All pieces of cloth were rendered using path tracing
143
with deferred shading [Eisenacher et al. 2013], simulating rough di-
144
electric materials with diffuse transmittance, together with albedo,
145
bump and opacity textures. For these, a set of close-up pictures
146
perpendicular to the fabrics was taken to generate tileable seam-
147
less textures representing patches of 30x30 cm. The only exception
148
was polyester satin; given its more anisotropic reﬂectance and color
149
shifts, we relied on the empirical microcylinder model of Sadeghi
150
and colleages [2013]. Figure 2, shows the appearance of the ﬁnal
151
CG replicas.
152
The dynamics of the different fabrics were simulated by model-
153
ing the cloth as a triangular mesh, along with proximity forces to
154
prevent primitives near each other from colliding, as proposed by
155
Baraff and Witkin [1998]. Similarly, we use additional constraints
156
for cloth-object collisions. If continuous time collisions remain af-
157
ter the initial solve, we rely on the robust collision algorithm from
158
Bridson et al. [2002], augmented by a fail-safe that cancels impact
159
while maintaining sliding motion [Harmon et al. 2008]. We re-
160
lied on physical parameters given by the manufacturer when avail-
161
able (such as density and thickness, e.g., burlap weighs 207g/ m2
162
with 0.69mm thickness, while the values for silk are 207g/ m2 and
163
0.69mm); all the remaining parameters were manually adjusted to
164
obtain a result as close as possible to the real cloth properties (see
165
Figure 4).
166
We then rendered all possible combinations of appearance and dy-
167
namics, yielding 7x7=49 videos (six seconds each) replicating the
168
movement in the recorded video. Thus for each row (column) of
169
the matrix, only one rendered video matches the appearance with
170
the correct dynamics. In addition, to study the effect of viewing
171
distance on the perception of mismatched properties, we rendered
172
all of the stimuli at three different camera distances, resulting in
173
resolutions of 1728x1123, 1000x650 and 520x338 from close to
174
far viewing distances respectively. A selection from this full set
175
of 49x3=147 videos is included in this submission as supplemen-
176
tary material (the full set exceeds the upload limit). Note that we
177
rendered all videos with the swivel stool rotating in the opposite di-
178
rection from the real videos, to avoid that participants would base
179
their judgments on exact visual matching.
180
4
Experiments
181
To answer the questions set out in our introduction, we conducted
182
two perception experiments with 63 naive participants (34F/29M,
183
aged 18–27) with varying levels of experience in computer graph-
184
ics. We counterbalanced the order in which they performed Exper-
185
iment 1 and Experiment 2, to avoid ordering effects.
186
4.1
Experiment One: Ground Truth comparison
187
The goal of the ﬁrst experiment is twofold: ﬁrstly, to evaluate how
188
effective the simulations were at capturing the appearance and dy-
189
namics of the real stimuli; and secondly, to determine whether ei-
190
ther dynamics or appearance were more important when animating
191
photo-realistic cloth.
192
We chose an experimental design where each participant only
193
watches a subset of the stimuli, in order to avoid fatigue effects.
194
Thus, the stimuli are distributed among participants ensuring that
195
each video is seen by 45 different people, and each person sees 105
196
different samples of the total set of 147.
197
Two equally calibrated screens of the same model were used for the
198
Figure 4: Comparison between the movements of the real cloth
smaples and the CG replicas. The ﬁrst row shows the cotton ro-
tating at the maximum speed. The second row shows the burlap at
the frame just before starting to stabilize. Note that the real and
CG samples are rotating in the same direction in these images just
for comparison, but do so in opposite directions during the experi-
ments to avoid exact image matching. To emulate the cloth motion,
we paid special attention to the number, size and shape of the folds
created (both at static and dynamic frames), the amount of bounc-
ing, the effect of air forces, and the maximum height and width
reached when rotating. For further comparisons, a selection of the
videos are included in the supplementary material.
Figure 5: Two screen layout for the experiment 1. On the left,
the navigation screen with the seven real (ground truth) reference
fabrics. Each thumbnail has a radio button for selection and a
replay button. On the right, the CG cloth that is currently being
displayed.
experiment (Dell U2311H IPS FullHD 23”). On the right screen,
199
one of the 147 rendered videos is shown, and the participant is
200
asked the question: ’Which of the reference cloths on the left best
201
matches the one on the right?’.
The participant can answer by
202
choosing any of the seven reference cloths shown in thumbnails
203
on the left (Figure 5). She can replay any of these reference ground
204
truth videos again, as many times as needed until an answer is given
205
(there is no time limit). Each time a reference video is replayed at
206
full resolution on the left, the current CG replica that is being eval-
207
uated is played on the right for comparison purposes. Both videos
208
are synchronized, but the cloths rotate in opposite directions to dis-
209
courage exact visual pattern matching.
210
At the start of the experiment, we ensure all participants have famil-
211
iarized themselves with all real stimuli. All participants are shown
212
a representative frame of every one of the seven reference videos as
213
a thumbnail on the left screen. They view all of the videos by click-
214
ing on each of these thumbnails, and the corresponding six-second
215
video is played on the right screen. They can repeat each one as
216
many times as needed. The experiment took between 25 and 45
217
minutes, separated in two halves by a 5-minute break.
218


---

Figure 6: Experiment 1 results, summarized as a radar graph and
collapsed over distance (which had no effect). The colored areas
in the graph represent how often each Response was given for the
Appearance/Dynamics combinations depicted on the perimeter.
Experiment One: Results.
Because of the way we designed our
219
experiment, we were able to cross-tabulate all participant responses
220
by summarizing them in a Multi-way Frequency Table. The variable
221
combinations for which frequency counts were calculated were: (1)
222
Distance x 3 (close, medium, far), (2) Appearance x 7 (denoted A-
223
Burlap, A-Canvas, A-Cotton, A-Denim, A-Linen, A-Polyester, A-
224
Silk), (3) Dynamics x 7 (D-Burlap – D-Silk) and (4) Response x 7
225
(R-Burlap – R-Silk). The results are shown in Figure 6.
226
We then analyzed these data using Log-Linear Analysis, which al-
227
lows us to ﬁnd the best model to ﬁt the observed data. In the case
228
of Figure 6, the best model was (2,4), (3,4), meaning that there was
229
a main effect of both Appearance(2) and Dynamics (3) on the Re-
230
sponse (4) given. However, the distance from the camera had no
231
effect on the responses. From Figure 6 we can see that appear-
232
ance dominated the responses for three fabrics: Burlap, Silk and
233
Polyester. There was more confusion between the other materials.
234
We also looked at how often Dynamics affected the choices, and
235
the only material where dynamics was very inﬂuential was for Silk,
236
where the green line in the ﬁgure shows how the response was al-
237
ways silk when the dynamics were silk, and silk was also often
238
picked when the appearance was a different material (e.g., see the
239
green spike for A-Burlap).
240
4.2
Experiment Two: Identifying Mismatches
241
The main goal of this experiment is to determine how accurate par-
242
ticipants were at identifying mismatches between the appearance
243
and dynamics of photo-realistic cloth animations. First, as in Ex-
244
periment One, participants are shown the seven real videos at the
245
beginning and are allowed to replay them until they become famil-
246
iar with them. Once the test begins, one of the recorded videos
247
is shown on the left screen while two CG videos from our stim-
248
uli matrix are shown side-by-side on the right screen. One of the
249
CG videos is always the corresponding replica of the real video
250
shown, with matching appearance and dynamics, while the other
251
one has been rendered with either the appearance or the dynam-
252
ics from a different cloth. The order is randomized for each pair
253
Figure 7: Experiment 2 results, summarized as a radar graph and
collapsed over distance (which had no effect). The outermost labels
on the perimeter indicate the “correct” fabric, while the innermost
ones show the mis-matched one. The two line graphs indicate the
percentage of mismatches accurately detected for the two types of
mismatch: appearance or dynamics.
of stimuli. This leads to 252 combinations in total: 7 fabrics x
254
12 mismatched options (6 each for appearance and dynamics) x 3
255
viewing distances. The participant is asked which of the two sim-
256
ulated cloths on the right is most similar to the ground-truth cloth
257
video shown on the left. There is no time limit, and the participant
258
is allowed to replay the videos as often as necessary.
259
As in the previous experiment, we opted for an experimental design
260
where each participant only watches a subset of the stimuli in order
261
to avoid fatigue effects. Thus, the stimuli are distributed so as to
262
ensure that each stimulus pair is seen by 45 different people, and
263
each person sees 180 different samples of the total set of 252.
264
This experiment lasted between 50 and 70 minutes, again divided
265
in two parts by a break of 5–10 minutes. The experiment was per-
266
formed using the same screens and controlled settings as in Exper-
267
iment One.
268
Experiment Two: Results.
As in the previous experiment, we
269
were able to cross-tabulate all participant data by summarizing
270
the percentage of correctly identiﬁed mismatches in a multi-way
271
frequency table, and statistically analyzed them using Log-Linear
272
Analysis. Again, distance had no effect on the results, but both
273
Appearance, Dynamics, and their interaction did. The results are
274
shown in Figure 7. We can again see that appearance mismatches
275
were most easily detected for most, but not all, fabrics, whereas
276
participants were more confused about the dynamics mismatches.
277
5
Conclusions
278
In this paper, we have presented the results of two perceptual exper-
279
iments where we explored the interactions of appearance and dy-
280
namics of seven common woven fabrics. We demonstrate how ap-
281
pearance dominates over dynamics, except for the few cases where
282
dynamics are very characteristic, such as in the case of silk. We
283
also found that these effects are robust across different viewing dis-
284
tances.
285


---

As future work, it would be interesting to consider some other fac-
286
tors that may have an effect on the perception of moving cloth (e.g.
287
different illumination conditions such as environment lighting), or
288
to explore more deeply the inﬂuence of the most important fac-
289
tors of cloth simulation considered here (e.g. BRDF and spatial
290
frequency of the textures in the case of the appearance, dynamics
291
parameters in the case of motion synthesis). Finally, performing a
292
similar study with animated characters wearing clothes made from
293
these fabrics would allow us to conﬁrm our ﬁndings in more eco-
294
logically valid and familiar scenarios.
295
Acknowledgements
296
References
297
BARAFF, D., AND WITKIN, A. 1998. Large steps in cloth simula-
298
tion. In Proceedings of the 25th annual conference on Computer
299
graphics and interactive techniques, ACM, 43–54.
300
BARTZ, D., CUNNINGHAM, D., FISCHER, J., AND WALLRAVEN,
301
C. 2008. The role of perception for computer graphics. Euro-
302
graphics state-of-the-art-reports, 65–86.
303
BHAT, K. S., TWIGG, C. D., HODGINS, J. K., KHOSLA, P. K.,
304
POPOVI´C, Z., AND SEITZ, S. M. 2003. Estimating cloth simu-
305
lation parameters from video. In Proceedings of the 2003 ACM
306
SIGGRAPH/Eurographics symposium on Computer animation,
307
37–51.
308
BOUMAN, K. L., XIAO, B., BATTAGLIA, P., AND FREEMAN,
309
W. T. 2013. Estimating the material properties of fabric from
310
video. In 2013 IEEE International Conference on Computer Vi-
311
sion (ICCV), 1984–1991.
312
BRIDSON, R., FEDKIW, R., AND ANDERSON, J. 2002. Robust
313
treatment of collisions, contact and friction for cloth animation.
314
In ACM Transactions on Graphics (ToG), vol. 21, 594–603.
315
DANA, K. J., VAN GINNEKEN, B., NAYAR, S. K., AND KOEN-
316
DERINK, J. J. 1999. Reﬂectance and texture of real-world sur-
317
faces. ACM Transactions on Graphics (TOG) 18, 1, 1–34.
318
DINGLIANA, J., AND O’SULLIVAN, C. 2000. Graceful degra-
319
dation of collision handling in physically based animation. In
320
Computer Graphics Forum, vol. 19, 239–248.
321
EISENACHER, C., NICHOLS, G., SELLE, A., AND BURLEY, B.
322
2013. Sorted deferred shading for production path tracing. In
323
Computer Graphics Forum, vol. 32, 125–132.
324
FERWERDA, J. A., PELLACINI, F., AND GREENBERG, D. P.
325
2001. Psychophysically based model of surface gloss percep-
326
tion. In Photonics West 2001-Electronic Imaging, International
327
Society for Optics and Photonics, 291–301.
328
FILIP, J., CHANTLER, M. J., GREEN, P. R., AND HAINDL, M.
329
2008. A psychophysically validated metric for bidirectional tex-
330
ture data reduction. ACM Trans. Graph. 27, 5, 138.
331
FLEMING, R. W., AND B ¨ULTHOFF, H. H. 2005. Low-level image
332
cues in the perception of translucent materials. ACM Transac-
333
tions on Applied Perception (TAP) 2, 3, 346–382.
334
FLEMING, R. W., DROR, R. O., AND ADELSON, E. H. 2001.
335
How do humans determine reﬂectance properties under un-
336
known illumination?
337
FLEMING, R. W., DROR, R. O., AND ADELSON, E. H. 2003.
338
Real-world illumination and the perception of surface reﬂectance
339
properties. Journal of Vision 3, 5, 3.
340
GARCIA, M., DINGLIANA, J., AND O’SULLIVAN, C. 2008. Per-
341
ceptual evaluation of cartoon physics: accuracy, attention, ap-
342
peal. In Proceedings of the 5th symposium on Applied perception
343
in graphics and visualization, ACM, 107–114.
344
GKIOULEKAS, I., XIAO, B., ZHAO, S., ADELSON, E. H., ZICK-
345
LER, T., AND BALA, K.
2013.
Understanding the role of
346
phase function in translucent appearance. ACM Transactions on
347
Graphics (TOG) 32, 5, 147.
348
HAN, D., HSU, S.-W., MCNAMARA, A., AND KEYSER, J. 2013.
349
Believability in simpliﬁcations of large scale physically based
350
simulation. In Proceedings of the ACM Symposium on Applied
351
Perception, 99–106.
352
HARMON, D., VOUGA, E., TAMSTORF, R., AND GRINSPUN, E.
353
2008.
Robust treatment of simultaneous collisions.
In ACM
354
Transactions on Graphics (TOG), vol. 27, 23.
355
HOYET, L., MCDONNELL, R., AND O’SULLIVAN, C. 2012. Push
356
it real: perceiving causality in virtual interactions. ACM Trans-
357
actions on Graphics (TOG) 31, 4, 90.
358
JARABO, A., EYCK, T. V., SUNDSTEDT, V., BALA, K., GUTIER-
359
REZ, D., AND O’SULLIVAN, C. 2012. Crowd light: Evaluating
360
the perceived ﬁdelity of illuminated dynamic scenes. In Com-
361
puter Graphics Forum, vol. 31, 565–574.
362
JARABO, A., WU, H., DORSEY, J., RUSHMEIER, H.,
AND
363
GUTIERREZ, D. 2014. Effects of approximate ﬁltering on the
364
appearance of bidirectional texture functions. IEEE Transactions
365
on Visualization and Computer Graphics 20, 6.
366
KOZLOWSKI, O., AND KAUTZ, J. 2007. Is accurate occlusion of
367
glossy reﬂections necessary? In Proceedings of the 4th sympo-
368
sium on Applied perception in graphics and visualization, ACM,
369
91–98.
370
KˇRIV ´ANEK, J., FERWERDA, J. A., AND BALA, K. 2010. Effects
371
of global illumination approximations on material appearance.
372
In ACM Transactions on Graphics (TOG), vol. 29, 112.
373
MCDONNELL,
R.,
DOBBYN,
S.,
COLLINS,
S.,
AND
374
O’SULLIVAN,
C.
2006.
Perceptual evaluation of lod
375
clothing for virtual humans. In Proceedings of the 2006 ACM
376
SIGGRAPH/Eurographics symposium on Computer animation,
377
117–126.
378
MCNAMARA, A., MANIA, K., AND GUTIERREZ, D. 2011. Per-
379
ception in graphics, visualization, virtual environments and ani-
380
mation. In SIGGRAPH Asia 2011 Courses, ACM, 17.
381
MYSZKOWSKI, K. 2002. Perception-based global illumination,
382
rendering, and animation techniques. In Proceedings of the 18th
383
spring conference on Computer graphics, ACM, 13–24.
384
O’SULLIVAN, C., AND DINGLIANA, J. 2001. Collisions and per-
385
ception. ACM Transactions on Graphics (TOG) 20, 3, 151–168.
386
O’SULLIVAN, C., RADACH, R., AND COLLINS, S.
1999.
A
387
model of collision perception for real-time animation. In Pro-
388
ceedings of Computer Animation and Simulation.
389
O’SULLIVAN, C., DINGLIANA, J., GIANG, T., AND KAISER,
390
M. K. 2003. Evaluating the visual ﬁdelity of physically based
391
animations. ACM Transactions on Graphics (TOG) 22, 3, 527–
392
536.
393
O’SULLIVAN, C., HOWLETT, S., MORVAN, Y., MCDONNELL,
394
R., AND OCONOR, K. 2004. Perceptually adaptive graphics.
395
Eurographics state of the art reports 4, l.
396


---

PELLACINI, F., FERWERDA, J. A., AND GREENBERG, D. P.
397
2000. Toward a psychophysically-based light reﬂection model
398
for image synthesis.
In Proceedings of the 27th annual con-
399
ference on Computer graphics and interactive techniques, ACM
400
Press/Addison-Wesley Publishing Co., 55–64.
401
RAMANARAYANAN, G., FERWERDA, J., WALTER, B.,
AND
402
BALA, K. 2007. Visual equivalence: towards a new standard
403
for image ﬁdelity. In ACM Transactions on Graphics (TOG),
404
vol. 26, 76.
405
RAMANARAYANAN, G., BALA, K., AND FERWERDA, J. A. 2008.
406
Perception of complex aggregates.
In ACM Transactions on
407
Graphics (TOG), vol. 27, 60.
408
REITSMA, P. S., AND POLLARD, N. S. 2003. Perceptual metrics
409
for character animation: sensitivity to errors in ballistic motion.
410
In ACM Transactions on Graphics (TOG), vol. 22, 537–542.
411
SADEGHI, I., BISKER, O., DE DEKEN, J., AND JENSEN, H. W.
412
2013. A practical microcylinder appearance model for cloth ren-
413
dering. ACM Transactions on Graphics (Presented at ACM SIG-
414
GRAPH 2013). 32, 2 (Apr.), 14:1–14:12.
415
SIGAL, L., MAHLER, M., DIAZ, S., MCINTOSH, K., CARTER,
416
E., RICHARDS, T., AND HODGINS, J.
2015.
A perceptual
417
control space for garment simulation. In ACM Transactions on
418
Graphics (Proc.Siggraph 2015).
419
STOKES, W. A., FERWERDA, J. A., WALTER, B., AND GREEN-
420
BERG, D. P. 2004. Perceptual illumination components: a new
421
approach to efﬁcient, high quality global illumination rendering.
422
In ACM Transactions on Graphics (TOG), vol. 23, 742–749.
423
VANGORP, P., LAURIJSSEN, J., AND DUTR´E, P. 2007. The in-
424
ﬂuence of shape on the perception of material reﬂectance. ACM
425
Transactions on Graphics (TOG) 26, 3, 77.
426
VICOVARO, M., HOYET, L., BURIGANA, L., AND O’SULLIVAN,
427
C.
2012.
Evaluating the plausibility of edited throwing ani-
428
mations. In Proceedings of the ACM SIGGRAPH/Eurographics
429
Symposium on Computer Animation, Eurographics Association,
430
175–182.
431
WESTLUND, H. B., AND MEYER, G. W. 2001. Applying appear-
432
ance standards to light reﬂection models. In Proceedings of the
433
28th annual conference on Computer graphics and interactive
434
techniques, ACM, 501–51.
435
WILLS, J., AGARWAL, S., KRIEGMAN, D., AND BELONGIE, S.
436
2009. Toward a perceptual space for gloss. ACM Transactions
437
on Graphics (TOG) 28, 4, 103.
438
YEH, T. Y., REINMAN, G., PATEL, S. J., AND FALOUTSOS, P.
439
2009. Fool me twice: Exploring and exploiting error tolerance in
440
physics-based animation. ACM Transactions on Graphics (TOG)
441
29, 1, 5.
442
