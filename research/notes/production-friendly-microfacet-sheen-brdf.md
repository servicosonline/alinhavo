---
title: Production Friendly Microfacet Sheen BRDF
id: production-friendly-microfacet-sheen-brdf
tags:
- threejs-tecido-realismo-prova-8dc321
- fabric-surface
created: '2026-12-29T01:08:01.661347Z'
updated: '2026-12-29T01:15:28.928988Z'
source: https://blog.selfshadow.com/publications/s2017-shading-course/imageworks/s2017_pbs_imageworks_sheen.pdf
source_domain: blog.selfshadow.com
fetched_at: '2026-12-29T01:08:01.659347Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: institutional
content_type: paper
deprecated: false
summary: 'Estevez and Kulla (Imageworks 2017) ''Charlie'' sheen: D = (2+1/r) sin^(1/r)(theta)/(2
  pi), fitted Lambda shadowing, albedo-scaling layering over the base, and a non-reciprocal
  terminator-softening tweak.'
raw_file: raw/production-friendly-microfacet-sheen-brdf.pdf
---

Production Friendly Microfacet Sheen BRDF
Alejandro Conty Estevez∗
Sony Pictures Imageworks
Christopher Kulla†
Sony Pictures Imageworks
Figure 1:
Our sheen specular lobe layered over a red diffuse BRDF with increasing roughness.
From left to right r
=
0.15, 0.25, 0.40, 0.65 and 1.0. Low roughness keeps the specular highlight at the grazing angle, and as it grows the sheen reﬂection
dominates. Our lobe keeps the terminator soft even at high roughness values at the cost of a small non-physical adjustment.
Abstract
We present a microfacet distribution to simulate the back-scattering
properties of cloth-like materials.
This distribution is computa-
tionally inexpensive and produces a softer, more artist-friendly
look than existing solutions. We also provide a good ﬁt for the
physically-based shadowing term, a straight-forward way of layer-
ing as an OSL building block for shaders, and some non-physical
artistic adjustment for a softer light terminator.
Keywords: rendering, shading, BRDF
Concepts: •Computing methodologies →Reﬂectance model-
ing;
1
Overview
This BRDF is based on the usual microfacet equation where the
scattering is deﬁned as a function of some micronormal density. We
follow up on the approach of using cylindrical microﬁbers [Ashik-
min et al. 2000] as the main source of scattering. We propose a
convenient and inexpensive distribution D with a better look, and a
good shadowing term approximation G. Our BRDF uses the com-
mon form:
f(ωo, ωi) =
F G D
4 |ωo · N| |ωi · N|.
(1)
In order to layer this BRDF as a specular response on top of other
substrates, we follow an albedo-scaling [Kelemen and Szirmay-
Kalos 2001] technique.
Using albedo from a look-up table we
∗e-mail: aconty@imageworks.com
†e-mail: ckulla@imageworks.com
Permission to make digital or hard copies of all or part of this work for
personal or classroom use is granted without fee provided that copies are not
made or distributed for proﬁt or commercial advantage and that copies bear
this notice and the full citation on the ﬁrst page. Copyrights for components
of this work owned by others than ACM must be honored. Abstracting with
credit is permitted. To copy otherwise, or republish, to post on servers or to
redistribute to lists, requires prior speciﬁc permission and/or a fee. Request
permissions from permissions@acm.org. c⃝2017 ACM.
CONFERENCE PROGRAM NAME, MONTH, DAY, and YEAR
ISBN: THIS-IS-A-SAMPLE-ISBN...$15.00
DOI: http://doi.acm.org/THIS/IS/A/SAMPLE/DOI
avoid energy gain in the mix. As a ﬁnal touch we apply a single
non-physical modiﬁcation to comply with artistic expectations re-
garding the light terminator.
2
Microfacet Distribution
The main specular response from a velvet-like material comes from
micro-ﬁbers mainly oriented in the normal direction. There will be
some random deviation from this direction, so the distribution of
normals will not be a singular peak in the grazing direction. Instead
of using a reversed gaussian-like distribution [Ashikmin et al. 2000]
we propose an exponentiated sinusoidal:
D(m) = (2 + 1/r) sin1/r θ
2π
,
(2)
where r is a roughness parameter in (0, 1] to modulate how much
the microﬁbers diverge from the normal direction.
r
1.0
0.5
π/2
π/4
θ
Figure 2: Our density function plot over θ and the roughness r. It
becomes sharper and more concentrated at the grazing angle as r
approaches 0
While sampling micronormals is straightforward using the inverted
CDF, this can be problematic for grazing distributions because the
weights will be divided by cos θm, which can become very small.
Additionally, the reﬂected vector often gets scattered below the sur-
face. We found plain uniform sampling of the upper hemisphere to
be more effective.


---

Figure 3: Ashikhmin-Shirley Velvet model on the left and ours on
the right. Upper and lower rows show two different lighting condi-
tions. The dark spot on the light’s direction is a common issue with
their distribution. Our sine based alternative offers a softer look.
r
a
b
c
d
e
0.0
25.3245
3.32435
0.16801
−1.27393
−4.85967
1.0
21.5473
3.82987
0.19823
−1.97760
−4.32054
Table 1: Values for our Λ curve ﬁtting. We interpolate parameters
P = (1 −r)2P0.0 + (1 −(1 −r)2)P1.0
3
Shadowing Term
Following the projected-area normalization procedure [Heitz 2014]
we ﬁnd G numerically, since there is no easy analytical solution to
R
Ω⟨ω · m⟩D(m)dm. Instead of using a look-up table we found a
good ﬁt for Λ:
Λ(θ) =
(
eL(cos θ)
if cos θ < 0.5
e2 L(0.5)−L(1−cos θ)
otherwise,
(3)
where L(x) = a/(1 + bxc) + dx + e, and the a, b, c, d, e values
were found by curve ﬁtting. We obtained ﬁts for r = 0 and r = 1,
as shown in Table 1. For intermediate roughness values, we inter-
polate using (1 −r)2. The ﬁnal shadowing function is computed
using the correlated form 1/(1 + Λ(ωo) + Λ(ωi))
4
Terminator Softening
Terminator issues often emerge in back-scattering BRDFs, even in a
volume interpretation of velvet [Koenderink and Pont 2003]. While
our model softens the terminator by means of the shadowing term,
artists felt that the transition was still too abrupt and visually dis-
tracting. We softened the transition further by modifying our light-
side Λ-function as follows:
Λ′(θi) = Λ(θi)1+2(1−cos θi)8.
(4)
This is the only point where we break the physical model and make
the BRDF non-reciprocal. The effect can be seen in Figure 4.
Figure 4: Top row shows our model with the terminator softening
in-place. Middle row shows the raw model without the ﬁx. Even
though the shading is plausible, artists preferred the softer look
of the modiﬁed shadowing. Bottom row is the Ashikhmin-Shirley
model.
5
Layering
We use an albedo-scaling technique [Kelemen and Szirmay-Kalos
2001] to layer this BRDF as a specular response on top of any other
arbitrary BSDF. However, we ignore the substrate BSDF renormal-
ization. We obtain the albedos for incoming and outgoing directions
αi, αo and scale the nested lobe by min(αi, αo). While this incurs
some energy loss, the artists have not found it objectionable.
Ci = b a s e c o l o r ∗d i f f u s e (N) + Kt ∗t r a n s l u c e n t (N) ;
Ci = sheen ( Ci , N,
s p e c t i n t ,
roughness ) ;
The OSL API demonstrated above allows a very practical nesting.
Note, we pass Ci to sheen() so that the renderer can handle the
scaling instead of creating a linear combination of the components
in OSL. Our closure guarantees there is no energy gain by applying
the albedo scaling to the nested closure, which can be any energy-
preserving combination. This building block is, therefore, transpar-
ently integrated with the rest of our shading system.
References
ASHIKMIN, M., PREMOˇZE, S., AND SHIRLEY, P.
2000.
A
microfacet-based brdf generator. In Proceedings of the 27th An-
nual Conference on Computer Graphics and Interactive Tech-
niques, ACM Press/Addison-Wesley Publishing Co., New York,
NY, USA, SIGGRAPH ’00, 65–74.
HEITZ, E. 2014. Understanding the masking-shadowing function
in microfacet-based brdfs. Journal of Computer Graphics Tech-
niques (JCGT) 3, 2 (June), 48–107.
KELEMEN, C., AND SZIRMAY-KALOS, L. 2001. A microfacet
based coupled specular-matte brdf model with importance sam-
pling. In Eurographics 2001 - Short Presentations, Eurographics
Association.
KOENDERINK, J., AND PONT, S. 2003. The secret of velvety skin.
Machine Vision and Applications 14, 4, 260–268.
