---
title: Journal of Computer Graphics Techniques Vol. 14, No. 1, 2025
id: journal-of-computer-graphics-techniques-vol-14-no-1-2025
tags:
- threejs-tecido-realismo-prova-8dc321
- three-js
created: '2026-12-29T01:16:36.989481Z'
updated: '2026-12-29T01:24:33.066828Z'
source: https://arxiv.org/abs/2410.18026
source_domain: arxiv.org
fetched_at: '2026-12-29T01:16:36.987096Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: institutional
content_type: paper
deprecated: false
summary: 'EON (JCGT 2025): difusão rugosa que conserva energia, base do diffuseRoughness
  do three r187'
raw_file: raw/journal-of-computer-graphics-techniques-vol-14-no-1-2025.pdf
doi: arXiv:2410.18026
citation_count: 3
venue: arXiv.org
---

Journal of Computer Graphics Techniques Vol. 14, No. 1, 2025
http://jcgt.org
EON: A Practical Energy-Preserving
Rough Diffuse BRDF
Jamie Portsmouth
Autodesk
Peter Kutz
Adobe
Stephen Hill
Lucasfilm
Figure 1. Lambert model (left), the classic “qualitative” Oren–Nayar QON model (center),
and our new EON model (right), all at maximal roughness and the same single-scattering
albedo color. The top and bottom rows show front and side-lit cases respectively. The EON
model compensates for the energy loss of the QON model, producing similar brightness to the
Lambert model combined with the characteristic “flattening” and enhanced backscattering of
the Oren–Nayar model.
Abstract
We introduce the energy-preserving Oren–Nayar (EON) model for reflection from rough sur-
faces. Unlike the popular qualitative Oren–Nayar model (QON) and its variants, our model
is energy preserving via analytical energy compensation. We include self-contained GLSL
source code for efficient evaluation of the new model and importance sampling based on a
novel technique we term Clipped Linearly Transformed Cosine (CLTC) sampling.
116
ISSN 2331-7418
arXiv:2410.18026v3  [cs.GR]  29 Dec 2025


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
1.
Introduction
The original rough diffuse surface reflectance model of Oren and Nayar [1994] has
been highly influential in computer graphics. They noted that real materials do not
necessarily exhibit Lambertian behavior, but instead appear “flatter” with less edge
darkening and lower contrast. To explain this, they introduced a V-cavity–based mi-
crofacet model (in the geometrical optics limit), parameterized by a scalar roughness
parameter σ and single-scattering albedo color ρ, where Lambertian behavior is re-
covered in the σ →0 limit. This exhibits a peak in backscattering at grazing con-
figurations (i.e., when the incident and outgoing photon directions are both almost
parallel to the surface and almost opposite in direction), which aligns with the behav-
ior of real materials. Figure 2 shows examples of the flat and bright appearance of
the various Oren–Nayar models compared to the Lambertian model, caused by this
backscattering.
Oren and Nayar [1994] presented their full model as well as a more approximate
“qualitative” version. The full version (henceforth the full Oren–Nayar model, or
fullON) accounts for both single and double scattering (due to interreflections) on the
microfacet surface. Figure 3 shows the fullON BRDF as the blue curve, where the
backscattering peak is most prominent in the grazing configuration in the upper right
panel.
The cheaper “qualitative” variant of the model—henceforth the qualitative Oren–
Nayar model or QON for short—ignores the double scattering interreflections. We
review the mathematical form of the QON model in Section 2.1. This QON model has
been widely used in the industry as the fullON model is more complex to implement
(a) Lambert
(b) fullON
(c) QON
(d) EON
Figure 2. Backscattering from smooth (top left) and maximally rough diffuse BRDFs.
117


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
-90°
-45°
0°
45°
90°
o
0.00
0.05
0.10
0.15
0.20
0.25
BRDF value × cos(
i)
i: 0 , : 0
Lambert
Full ON
QON
Footnote QON
Fujii QON
FON
EON
-90°
-45°
0°
45°
90°
o
0.00
0.05
0.10
0.15
0.20
0.25
BRDF value × cos(
i)
i: 45 , : 0
Lambert
Full ON
QON
Footnote QON
Fujii QON
FON
EON
-90°
-45°
0°
45°
90°
o
0.00
0.05
0.10
0.15
0.20
0.25
BRDF value × cos(
i)
i: 80 , : 0
Lambert
Full ON
QON
Footnote QON
Fujii QON
FON
EON
-90°
-45°
0°
45°
90°
o
0.00
0.05
0.10
0.15
0.20
0.25
BRDF value × cos(
i)
i: 0 , : 45
Lambert
Full ON
QON
Footnote QON
Fujii QON
FON
EON
-90°
-45°
0°
45°
90°
o
0.00
0.05
0.10
0.15
0.20
0.25
BRDF value × cos(
i)
i: 45 , : 45
Lambert
Full ON
QON
Footnote QON
Fujii QON
FON
EON
-90°
-45°
0°
45°
90°
o
0.00
0.05
0.10
0.15
0.20
0.25
BRDF value × cos(
i)
i: 80 , : 45
Lambert
Full ON
QON
Footnote QON
Fujii QON
FON
EON
-90°
-45°
0°
45°
90°
o
0.00
0.05
0.10
0.15
0.20
0.25
BRDF value × cos(
i)
i: 0 , : 90
Lambert
Full ON
QON
Footnote QON
Fujii QON
FON
EON
-90°
-45°
0°
45°
90°
o
0.00
0.05
0.10
0.15
0.20
0.25
BRDF value × cos(
i)
i: 45 , : 90
Lambert
Full ON
QON
Footnote QON
Fujii QON
FON
EON
-90°
-45°
0°
45°
90°
o
0.00
0.05
0.10
0.15
0.20
0.25
BRDF value × cos(
i)
i: 80 , : 90
Lambert
Full ON
QON
Footnote QON
Fujii QON
FON
EON
Figure 3. Comparison of the various Oren–Nayar models discussed in Section 1, plotted for
various input and output angles at 80% albedo and 50% roughness (corresponding to BRDF
input parameters σ = π/4 or r = 1/2 depending on the model). Note that the BRDF values
are multiplied by a foreshortening factor of cos θi, where θi is the zenith angle of the light
direction. These plots align with those in the article by Fujii [2013], which uses the same
conventions as those in the original paper by Oren and Nayar [1994].
and costly to evaluate (e.g., in MaterialX [Smythe and Stone 2018], OSL [Gritz et al.
2010], MDL [Kettner et al. 2015], and Arnold [Georgiev et al. 2018]).
Both of the original Oren–Nayar models, fullON and QON, are reciprocal but not
energy preserving. Indeed, both models violate energy preservation (i.e., lose energy)
and energy conservation (i.e., gain energy) for certain configurations of directions and
roughness values. In addition, the QON variant (the dark green curve in Figure 3) is
overly bright when backlit and exhibits a subtle discontinuity artifact in the shading,
which appears as a dark ring when rendering a sphere [Fujii 2013].
118


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
A modification to the original models of Oren–Nayar was later proposed by Fujii
[2013], who noted that the fullON model can be reasonably approximated via simple
modification of the coefficients of the QON model (this Fujii QON model is the dot-
dashed bright red curve in Figure 3). This model improves upon QON—incorporating
a tinted interreflection component, eliminating excessive forward scattering, and elim-
inating the dark ring artifact—but still suffers from the energy loss issue of the fullON
and QON models. Fujii thus proposed a second, simplified qualitative model that we
term the Fujii Oren–Nayar model or FON, which we discuss in detail in Section 2.2.
The FON model is the dashed darker red curve in Figure 3. This model was designed
to closely match the shape of the fullON model at lower computational cost while re-
ducing energy loss and fixing the discontinuity artifact. While this model is brighter
than fullON in most cases, it is also energy conserving. However, the FON model still
does not preserve energy and thus still appears to darken for high roughness values
(and thus fails a white-furnace test). Fujii [2013] also presented a numerical compar-
ison of all these models, which matches our Figure 3.1 This plot therefore also serves
as a check that our interpretation of the FON model is correct, since the statement of
it was somewhat unclear.
In Section 3 we present an analytical extension to the FON model that is recip-
rocal and explicitly energy preserving (thus passing a white-furnace test), which we
term energy-preserving Oren–Nayar, or EON. EON is the orange curve in Figure 3.
This augments the FON model with a term representing the full multiple-scattering
contribution missing from the other models. It is analytical and straightforward to
implement, and a high-quality fit can be found to its functional form for improved
efficiency. While EON (like FON) is not directly derived from an underlying micro-
physical theory, it provides a more practical model than any of the preceding Oren–
Nayar forms while preserving the qualitative appearance, which is both energy con-
serving and energy preserving (and thus brighter and more visually appealing), while
being as efficient and easy to implement as the existing standard QON model. In
Section 4 we provide an analytical importance sampling scheme for EON that takes
into account the backscattering peak (using a technique we introduce termed Clipped
Linearly Transformed Cosine sampling, or CLTC), significantly improving sample
variance compared to cosine-weighted hemispherical sampling. Figure 4 contains
renders of all of the BRDFs that are featured in Figure 3 for comparison.
1Note, the light green curve Footnote QON corresponds to this footnote in Oren and Nayar [1994]:
Discrepancies caused by the lack of the interreflection component in the qualitative
model can be partially compensated by replacing the constant 0.33 in coefficient A
with 0.57.
119


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
(a) Lambert
(b) fullON
(c) QON
(d) Footnote QON
(e) Fujii QON
(f) FON
(g) EON (exact)
(h) EON (approx)
Figure 4. Visual comparison of the Lambert model to the various Oren–Nayar models.
2.
Existing Oren–Nayar Models
2.1.
Qualitative Oren–Nayar (QON)
Oren and Nayar [1994] provided a simplified “qualitative” version of their model
(abbreviated QON), which is cheaper to evaluate and thus more suitable for real-time
use cases. We briefly review here the form and properties of this model, and derive a
novel analytical formula for its albedo.
The QON model takes the form (for incident and outgoing rays ωi and ωo, respec-
tively)
fq(ωi, ωo) = ρ
π
 Aq + Bq gq(ωi, ωo)

,
(1)
where ρ is an RGB color parameter2 controlling the overall albedo and the coefficients
2Note that RGB color parameters such as ρ are denoted in bold throughout.
120


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
Aq, Bq are given in terms of a roughness parameter σ:
Aq = 1 −0.5
σ2
σ2 + 0.33,
Bq = 0.45
σ2
σ2 + 0.09.
Thus in the limit σ →0, fq →ρ/π, which is the Lambert BRDF. In terms of the
polar angles θi, θo of the incident and outgoing rays to the normal and the azimuthal
angles ϕi, ϕo, the term gq(ωi, ωo) is
gq(ωi, ωo) = cos+(ϕi −ϕo) sin α tan β,
(2)
where3 x+ := max(x, 0), α := max(θi, θo), and β := min(θi, θo). Note that the
QON BRDF fq is symmetrical under the interchange ωi ↔ωo, and thus reciprocal. It
can equivalently be written more compactly in vector form with gq = s/tq:
fq(ωi, ωo) = ρ
π

Aq + Bq
s
tq

(3)
with the term s given by (with normal N)
s = ωi · ωo −(N · ωi)(N · ωo) = cos(ϕi −ϕo) sin θi sin θo
and term 1/tq given by
1
tq
=
(
0
if s ≤0
1/ max (N · ωi, N · ωo)
if s > 0.
(4)
According to Oren and Nayar [1994], the σ parameter is technically an angle giving
the standard deviation of the distribution of microfacet angles to the horizontal. We
adopt the range σ ∈[0, π/2] as suggested by Fujii [2013].
The left panel of Figure 5 shows a render of an object (the brown shader ball) with
the QON BRDF at σ = π/2. The right panel shows a QON white-furnace test (i.e.,
uniform illumination of the ρ = 1, σ = π/2 QON material, at 50 bounces) where,
with an energy-preserving BRDF, the object would blend into the background and
disappear at infinite bounce count. Clearly the QON model loses a significant amount
of energy. The left panel of Figure 5 shows the subtle “dark ring” artifact near the top
left of the brown shader ball, which was pointed out by Fujii [2013]. This is due to
the lack of continuity of the BRDF as it passes through s = 0.
We can verify this (numerically and analytically) by computing the directional
albedo of the QON model Eq(ωo), which is the energy reflected into direction ωo
3A notation borrowed from Akenine-M¨oller et al. [2018].
121


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
Figure 5. QON model single-bounce render and white-furnace test at σ = π/2. The dotted
blue line in the enhanced contrast inset indicates where the subtle “dark ring” artifact occurs.
under uniform illumination. This is given by the following integral of the BRDF w.r.t.
to projected solid angle element dω⊥
i , over the positive hemisphere H+ of ωi:
Eq(ωo) =
Z
H+
fq(ωi, ωo) dω⊥
i = ρ

Aq + Bq
π Gq(ωo)

,
(5)
where
Gq(ωo) =
Z
H+
gq(ωi, ωo) dω⊥
i .
(6)
The integral for Gq(ωo) factors into separate integrals over θi and ϕi:
Z π/2
0
sin θi cos θi sin α tan β dθi
Z 2π
0
cos+(ϕi −ϕo) dϕi.
(7)
The θi integral breaks into two terms according to whether θi < θo or θi ≥θo (due
to the definitions of α and β), which are easily evaluated. The ϕi integral reduces to
R π/2
−π/2 cos ϕi dϕi = 2. The resulting formula for Gq is
Gq(θo) = sin θo (θo −sin θo cos θo) + 2
3 tan θo
 1 −sin3 θo

.
(8)
Note that this is undefined at exactly grazing angle θo = π/2, but the limit is well-
defined: Gq(θo) →π/2 as θo →π/2. Thus, we have derived an analytical formula
for the directional albedo of the QON model.
Figure 6 shows the directional albedo ˆEq(ωo) as a function of view angle θo, for
various σ roughnesses (the hat on ˆEq denotes that the albedo is evaluated at ρ = 1).
The term ⟨ˆEq⟩=
R
H+ ˆEq(ωo) dω⊥
o /π is the average albedo, which can be com-
puted analytically as
⟨ˆEq⟩= Aq +
2
3 −64
45π

Bq.
(9)
122


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
0.0
0.2
0.4
0.6
0.8
1.0
Output angle 
o / 90
0.5
0.6
0.7
0.8
0.9
1.0
Albedo Eq(
o)
=0.00
=0.16
=0.31
=0.47
=0.63
=0.79
=0.94
=1.10
=1.26
=1.41
=1.57
0.0
0.2
0.4
0.6
0.8
1.0
1.2
1.4
1.6
Roughness 
0.0
0.2
0.4
0.6
0.8
1.0
Average albedo Eq
Figure 6. QON model albedos. Directional albedo ˆEq (left) and average albedo ⟨ˆEq⟩(right),
assuming ρ = 1 (the lines are the analytical formula given by Equations 5 and 8, and the dots
are the numerically evaluated integral).
Figure 6 shows the variation of the average albedo ⟨ˆEq⟩as a function of σ. This
corresponds to the total fraction of incident light energy that is reflected (into any di-
rection) under uniform incident illumination. As was apparent from the white-furnace
test, the QON model suffers from significant energy loss at high σ, i.e., does not pre-
serve energy. It also violates energy conservation (i.e., the albedo exceeds 1) for
grazing angles and low σ.4
2.2.
Fujii Oren–Nayar (FON)
A modification to the qualitative Oren–Nayar model that reduces the dark ring artifact
and avoids violations of energy conservation was proposed by Fujii [2013] (hence-
forth abbreviated FON). This has the same form as Equation 3, i.e.,
fF(ωi, ωo) = ρ
π

AF + BF
s
tF

,
(10)
but with modified t term (compared to Equation 4), changing the s ≤0 behavior,
1
tF
=
(
1
if s ≤0
1/ max (N · ωi, N · ωo)
if s > 0
(11)
and with modified A, B coefficients written in terms of a roughness parameter r:
AF =
1
1 +
  1
2 −2
3π

r,
BF = rAF.
In this model, the roughness parameter r is no longer an angle (like the σ of fullON
or QON) but instead an interpolation weight in the range r ∈[0, 1].
4It can be shown that the fullON model also violates energy conservation near grazing angles, except
at high roughness. It also does not preserve energy.
123


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
0.0
0.2
0.4
0.6
0.8
1.0
Output angle 
o / 90
0.5
0.6
0.7
0.8
0.9
1.0
Albedo EF(
o)
r=0.00
r=0.10
r=0.20
r=0.30
r=0.40
r=0.50
r=0.60
r=0.70
r=0.80
r=0.90
r=1.00
0.0
0.2
0.4
0.6
0.8
1.0
Roughness r
0.0
0.2
0.4
0.6
0.8
1.0
Average albedo EF
0.0
0.2
0.4
0.6
0.8
1.0
Output angle 
o / 90
0.0002
0.0001
0.0000
0.0001
0.0002
0.0003
0.0004
0.0005
approx - exact EF(
o)
Figure 7. FON model albedos: Directional albedo ˆEF (left) and average albedo ⟨ˆEF⟩(center),
assuming ρ = 1 (the lines are the analytical formula given by Equations 12 and 13, and the
dots are the numerically evaluated integral). The right panel shows the difference between the
analytical and approximate forms of the albedo given by Equations 13 and 14, respectively.
The directional albedo of the FON model, EF(ωo), is given by
EF(ωo) = ρ

AF + BF
π GF(ωo)

= ρ ˆEF(ωo),
(12)
where (referring to Equation 8)
GF(θo) = Gq(θo) −2
3 sin θo.
(13)
This is plotted in the left panel of Figure 7, for the ρ = 1 case. Note that ˆEF(ωo) →1
as θo →π/2 (for any roughness r), i.e., the model is energy preserving only at grazing
view angles (and energy conserving at all other view angles). In fact, the coefficients
AF, BF were apparently determined by requiring that ˆEF(π/2) = 1 and BF = rAF.
Here we provide a good approximation to the function GF(θo) that is more ef-
ficient to evaluate than the expression in Equation 13 (since the only trigonometric
term is cos θo, which is trivial in local space), given by the sum
GF(θo) ≈π
4
X
k=1
gk(1 −cos θo)k,
(14)
with coefficients gk as provided in the following table:
g1
g2
g3
g4
0.0571085289
0.491881867
−0.332181442
0.0714429953
The difference between the exact albedo evaluated using Equation 13 and the
approximate albedo evaluated using Equation 14 is less than 0.1% over the whole
angular range, as shown in the right panel of Figure 7.
The average albedo of the FON model, ⟨ˆEF⟩=
R
H+ ˆEF(ωo) dω⊥
o /π, can be
evaluated as
⟨ˆEF⟩= AF +
2
3 −28
15π

BF.
(15)
124


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
Figure 8. FON model single-bounce renders at r = 1, with a directional light and colored
albedo (left), and white-furnace test (right).
This is plotted in Figure 7, which shows there is still approximately 20% energy loss
at high roughness values. Figure 8 shows the shaderball render with the FON model at
r = 1 and the corresponding white-furnace test. This model fixes the ring artifact and
also performs better on the furnace test, but still loses energy at non-grazing angles.
3.
Energy-Preserving Oren–Nayar Model (EON)
The FON model still suffers from significant energy loss due to modeling only a low
number of scattering events between microfacets. We introduce the energy-preserving
Oren–Nayar model (or EON for short) that fixes this issue by following the energy
compensation approach of Kulla and Conty [2017] for microfacet conductor models,
where the missing energy due to multiple scattering is added back via a compensation
term designed to be reciprocal. In the EON model, we formulate the total BRDF as
the sum of the FON model BRDF of Equation 10 and a term representing scattering
orders not captured by the FON model:
fEON(ωi, ωo) = fF(ωi, ωo) + fms
F (ωi, ωo).
(16)
The multiple-scattering lobe is a reciprocal function constructed to have a constant
average albedo F, of the form
fms
F (ωi, ωo) = F
π
 
1 −ˆEF(ωi)
1 −⟨ˆEF⟩
! 
1 −ˆEF(ωo)
1 −⟨ˆEF⟩
!
.
(17)
The factor F corresponds to the fraction of total energy reflected due to the multiple-
scattering lobe, thus for ρ = 1 we require that F = 1−⟨ˆEF⟩in order that the average
albedo of the total BRDF equals 1.
125


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
Figure 9. EON model single-bounce renders at r = 1, with a directional light and colored
albedo (left) and white-furnace test (right).
To derive a suitable approximate form for F, we follow the approach described
by Jakob et al. [2014] and Kulla and Conty [2017]. We assume that the FON BRDF
corresponds to single scattering only. Then, considering the overall energy balance
at each bounce on the microfacet surface (approximating the incident illumination
in each case as uniform), at each vertex a fraction ρ of the energy is absorbed, a
fraction ⟨ˆEF⟩escapes the surface without further interaction (as for single scattering),
and a fraction 1 −⟨ˆEF⟩hits the surface again. Thus we can approximate F as the
following geometric series of terms, where the 1-bounce term is omitted since the
single-scattering BRDF accounts for that:
F
=
ρ⟨ˆEF⟩
| {z }
1-bounce
+ ρ

1 −⟨ˆEF⟩

ρ ⟨ˆEF⟩
|
{z
}
2-bounces
+ ρ2 
1 −⟨ˆEF⟩
2
ρ ⟨ˆEF⟩
|
{z
}
3-bounces
+ · · ·
=
ρ2⟨ˆEF⟩

1 −⟨ˆEF⟩

1 −ρ

1 −⟨ˆEF⟩
 .
(18)
As ρ →1, F →1 −⟨ˆEF⟩as required. A factor of ρ2 occurs in the numerator, since
the multiple-scattering lobe corresponds only to double scattering and higher order
[Hill 2018; Kulla and Conty 2017]. The final form of the multiple-scattering lobe is
thus:
fms
F (ωi, ωo) = ρ2
π
⟨ˆEF⟩
1 −ρ

1 −⟨ˆEF⟩


1 −ˆEF(ωi)
 
1 −ˆEF(ωo)


1 −⟨ˆEF⟩

.
(19)
126


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
(a) QON
(b) EON, single scattering only
(c) EON, multiple scattering only
(d) EON
Figure 10. Comparison of QON to the single- and multiple-scattering components of EON.
The corresponding directional albedo of this multiple-scattering lobe fms
F
is
Ems
F (ωo) = F

1 −ˆEF(ωo)

1 −⟨ˆEF⟩
.
(20)
Figure 9 shows the shader ball render and white-furnace test with this model at r = 1.
Since F →1 −⟨ˆEF⟩as ρ →1, the total directional albedo EF(ωo) + Ems
F (ωo) →1
also, so the EON model passes the white-furnace test. The EON model also inherits
from the FON model the fix to the ring artifact of QON.
The fms
F
term will produce a color shift due to the extra saturation caused by
multiple scattering (as shown on objects with different albedos in Figure 10). This is
physically reasonable, and in practice the extra saturation is only particularly notice-
able in cases with high roughness and high chromatic albedo. For use cases where
such a color shift is not artistically desirable, we provide the formulas in Appendix A
for inverting the desired albedo to obtain the corresponding ρ parameter required to
achieve it. Alternatively, the model can simply be evaluated with ρ = 1 (i.e., white)
and the result multiplied by the artist-specified color.
Listing 1 gives a self-contained GLSL implementation of the EON BRDF (Equa-
tion 16), and we also provide a function to compute the EON albedo (Equation 28).
127


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org

const float pi
= 3.14159265f;
const float rcppi
= 1.0f / pi;
const float constant1_FON = 0.5f - 2.0f / (3.0f * pi);
const float constant2_FON = 2.0f / 3.0f - 28.0f / (15.0f * pi);
float E_FON_exact(float mu, float r)
{
float AF = 1.0f / (1.0f + constant1_FON * r); // FON A coefficient
float BF = r * AF;
// FON B coefficient
float Si = sqrt(1.0f - (mu * mu));
float G = Si * (acos(mu) - Si * mu)
+ (2.0f / 3.0f) * ((Si / mu) * (1.0f - (Si * Si * Si)) - Si);
return AF + (BF * rcppi) * G;
}
float E_FON_approx(float mu, float r)
{
float mucomp = 1.0f - mu;
const float g1 = 0.0571085289f;
const float g2 = 0.491881867f;
const float g3 = -0.332181442f;
const float g4 = 0.0714429953f;
float GoverPi = mucomp * (g1 + mucomp * (g2 + mucomp * (g3 + mucomp * g4)));
return (1.0f + r * GoverPi) / (1.0f + constant1_FON * r);
}
// Evaluates EON BRDF value, given inputs:
//
rho = single-scattering albedo parameter
//
r = roughness in [0, 1]
//
exact = flag to select exact or fast approx. version
// Note that this implementation assumes throughout that the directions are
// specified in a local space where the z-direction aligns with the surface normal.
vec3 f_EON(vec3 rho, float r, vec3 wi_local, vec3 wo_local, bool exact)
{
float mu_i = wi_local.z;
// Input angle cos
float mu_o = wo_local.z;
// Output angle cos
float s = dot(wi_local, wo_local) - mu_i * mu_o;
// QON s term
float sovertF = s > 0.0f ? s / max(mu_i, mu_o) : s;
// FON s/t
float AF = 1.0f / (1.0f + constant1_FON * r);
// FON A coefficient
vec3 f_ss = (rho * rcppi) * AF * (1.0f + r * sovertF); // Single-scatter lobe
float EFo = exact ? E_FON_exact(mu_o, r):
// FON wo albedo (exact)
E_FON_approx(mu_o, r);
// FON wo albedo (approx)
float EFi = exact ? E_FON_exact(mu_i, r):
// FON wi albedo (exact)
E_FON_approx(mu_i, r);
// FON wi albedo (approx)
float avgEF = AF * (1.0f + constant2_FON * r);
// Average albedo
vec3 rho_ms = (rho * rho) * avgEF / (vec3(1.0f) - rho * (1.0f - avgEF));
const float eps = 1.0e-7f;
vec3 f_ms = (rho_ms * rcppi) * max(eps, 1.0f - EFo)
// Multi-scatter lobe
* max(eps, 1.0f - EFi)
/ max(eps, 1.0f - avgEF);
return f_ss + f_ms;
}
// Computes EON directional albedo:
vec3 E_EON(vec3 rho, float r, vec3 wi_local, bool exact)
{
float mu_i = wi_local.z;
// Input angle cos
float AF = 1.0f / (1.0f + constant1_FON * r);
// FON A coefficient
float EF = exact ? E_FON_exact(mu_i, r):
// FON wi albedo (exact)
E_FON_approx(mu_i, r);
// FON wi albedo (approx)
float avgEF = AF * (1.0f + constant2_FON * r); // Average albedo
vec3 rho_ms = (rho * rho) * avgEF / (vec3(1.0f) - rho * (1.0f - avgEF));
return rho * EF + rho_ms * (1.0f - EF);
}



Listing 1. GLSL code for evaluation of the EON model BRDF of Section 3.
128


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
4.
Importance Sampling the EON Model
The original Oren–Nayar model is typically importance-sampled using standard cosine-
weighted hemispherical sampling. While this perfectly importance-samples the model
in the zero-roughness (Lambertian) case, it is far from optimal in the high-roughness
case near grazing angles. This is shown by the red curve in Figure 11, which is the
variance of the throughput weight wj = (ωi · N)+ fEON/pj(ωi) (setting ρ = 1) for
the EON BRDF when sampled with cosine-weighted hemispherical sampling. The
variance increases by a factor of over 100 at grazing angles compared to normal in-
cidence. This is due to the cosine-weighted sampling greatly underestimating the
PDF of grazing directions generated by the EON BRDF. Uniformly sampling the
hemisphere produces the dotted black variance curve, which has lower variance than
cosine-weighted sampling at grazing angles, but has higher variance at non-grazing
angles.
Cosine-weighted hemispherical sampling amounts to sampling from the hemi-
spherical distribution function
DH(ωH) = (ωH · N)+
π
.
(21)
An improved importance sampling scheme can be obtained via a technique known as
Linearly Transformed Cosines (LTC) [Heitz et al. 2016], whereby a given direction
vector ωH sampled from this clamped cosine lobe is linearly transformed using a
matrix M, yielding ωi:5
ωi =
M ωH
∥M ωH∥.
(22)
The resulting lobe can be adjusted to best fit a cosine-weighted target BRDF by vary-
ing the matrix coefficients and can be efficiently sampled from via DH. The PDF of
the sampled direction ωi is then given by [Heitz et al. 2016]
D(ωi) = DH
 M−1 ωi
∥M−1 ωi∥
 ∂ωH
∂ωi
,
(23)
where the factor ∂ωH
∂ωi is the Jacobian of the transformation from ωH to ωi:
∂ωH
∂ωi
=
|M−1|
∥M−1 ωi∥3 .
(24)
5Note that we assume the usual convention for unidirectional path tracing, where the direction of the
outgoing ray ωo is known, and the incident ray direction ωi is the one being sampled. Both the incident
ray direction ωi and the outgoing ray direction ωo are oriented to point away from the surface, i.e., the
incident ray is in the opposite direction to incident photons, while the outgoing ray is parallel to outgoing
photons. Also note that the sampling would work equally well for the reverse case, when tracing paths
in the direction of light flow.
129


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
0.0
0.2
0.4
0.6
0.8
1.0
1.2
1.4
Output angle 
o
10
3
10
2
10
1
100
Variance of throughput weight
uniform
cosine weighted
LTC (non-negative)
LTC (general fit, discard negatives)
CLTC = LTC (general fit, clamped)
CLTC + uniform (MIS)
0.0
0.2
0.4
0.6
0.8
1.0
1.2
1.4
Output angle 
o
100
101
102
Maximum throughput weight
uniform
cosine weighted
LTC (non-negative)
LTC (general fit, discard negatives)
CLTC = LTC (general fit, clamped)
CLTC + uniform (MIS)
0.0
0.2
0.4
0.6
0.8
1.0
1.2
1.4
Output angle 
o
0.992
0.994
0.996
0.998
1.000
Mean throughput weight
uniform
cosine weighted
LTC (non-negative)
LTC (general fit, discard negatives)
CLTC = LTC (general fit, clamped)
CLTC + uniform (MIS)
Figure 11. Statistics of the throughput weight wj over 106 samples of the EON BRDF as a
function of angle, using the various techniques: variance of the weight (left), the maximum
weight (center), and the mean weight (right).
Rotating azimuthally into a space where the ωo direction (of the outgoing ray) has
the form ωo = (sin θo, 0, cos θo), we take the LTC transformation matrix to have the
most general form for an isotropic BRDF [Heitz et al. 2016]:
M =


a
0
b
0
c
0
d
0
1

,
(25)
where the a, c coefficients stretch the lobe radially in the x-y plane, while the b, d
coefficients shear the lobe in the x-z plane. The coefficients a, b, c, d are functions of
the outgoing angle θo and roughness r. These functions can be adjusted via a fitting
process to make the LTC lobe best match the shape of the cosine-weighted EON
BRDF, to better importance-sample the backscattering peak.
For our fitting we employed Mathematica’s NonlinearModelFit6 in two stages:
first generating a table of best-fit LTC matrices across µ = cos θo and r, and then fit-
ting polynomial or rational functions to this data for each of the coefficients. The goal
of this second step was to offer a self-contained and portable form for practitioners by
avoiding the need for a table lookup. The end result is provided by the GLSL function
ltc_coeffs in Listing 2.
One possible simplification is to set the coefficient d = 0, which guarantees that
the sampled directions of the LTC lobe lie in the positive hemisphere [Zeltner et al.
6With the default Automatic method and error function.

void ltc_coeffs(float mu, float r,
out float a, out float b, out float c, out float d)
{
a = 1.0f + r*(0.303392f + (-0.518982f + 0.111709f*mu)*mu + (-0.276266f + 0.335918f*mu)*r);
b = r*(-1.16407f + 1.15859f*mu + (0.150815f - 0.150105f*mu)*r)/(mu*mu*mu - 1.43545f);
c = 1.0f + r*(0.20013f + (-0.506373f + 0.261777f*mu)*mu);
d = r*(0.540852f + (-1.01625f + 0.475392f*mu)*mu)/(-1.0743f + (0.0725628f + mu)*mu);
}



Listing 2. LTC lobe coefficients a, b, c, d as a function of µ = cos θo and r, for importance
sampling of the EON model.
130


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
(a)
(b)
(c)
(d)
Figure 12. Geometry of CLTC importance sampling: (a) The LTC lobe (directions scaled by D(ωi))
for a near grazing angle ωo and r = 1. We seek to restrict sample directions to the positive half-space
of the x-y plane: ωi ∈H+. (b) In the untransformed space of DH, these directions correspond to
ωH ∈H−1
+ , the positive half-space of plane P with normal ˆnP. It follows that we should perform cosine-
weighted sampling of the upper hemisphere clipped by P (shown in green). We achieve this by uniformly
sampling the 2D projection of this subregion on the x-y plane and then (c) reprojecting back onto the
upper hemisphere. (d) Finally, we proceed as usual by applying the linear transform to obtain the sampled
output directions: ωi = M ωH.
2022]. This produces the “LTC (non-negative)” variance curve in dotted blue in Fig-
ure 11. Unfortunately, while this is an improvement on cosine-weighted and uniform
sampling, it still suffers from high variance at grazing angles, since the PDF is still
very low in this region.
To significantly reduce variance, the more general LTC matrix with a nonzero
d coefficient is required, which produces an LTC lobe that extends below the hemi-
sphere. The variance of this is shown in the “LTC (general fit)” curve in solid blue in
Figure 11. This greatly reduces the variance peak at grazing angles, but generates a
rather spiky variance curve. Also, on sampling from this lobe, directions that are gen-
erated below the hemisphere are effectively wasted as they have a throughput weight
of zero. This is not acceptable for renders at low sample count.
To prevent the generation of samples below the hemisphere, we modify the LTC
sampling to appropriately restrict the sampling domain of the clamped cosine lobe.
We refer to this as Clipped Linearly Transformed Cosine (CLTC) sampling. Figure 12
gives an overview of the method. This produces the CLTC green dashed variance
curves in Figure 11. The idea is that directions ωi ∈H+ that lie in the positive
half-space of the x-y plane (Figure 12(a)) correspond to untransformed directions
131


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
ωH ∈H−1
+
that are in the positive half-space of a plane P (Figure 12(b)). The
(unnormalized) normal to P is7
ˆnP = M−1 ˆx × M−1 ˆy = det(M−1)MT ˆz.
(26)
In the case of our fit, det(M−1) > 0 over all θo and r, so given Equation 26 and the
definition of M from Equation 25, ˆnP ∝MT ˆz = (d, 0, 1). As proof that directions
ωi remain in the positive half-space under transformation by M−1, it is sufficient to
show that M−1 ˆz · ˆnP > 0. This is the case since M−1 ˆz · ˆnP = det(M−1) and, as
previously stated, det(M−1) > 0.
It follows that the ωH region we must sample from is given by the positive hemi-
sphere clipped to the positive half-space of P. In other words, the full hemisphere
with a spherical lune omitted, as shown in Figure 12(b). The opening angle of this
removed lune is angle θP between the plane P and the x-y plane, given according to
the previous description by tan θP = d.
To sample from the remaining hemispherical subregion with the cosine-weighted
PDF DH(ωH) applied, we use the Nusselt analog, in which the correct PDF is ob-
tained by sampling uniformly from the projection of this subregion onto the x-y
plane, then reprojecting the sampled 2D point back onto the upper hemisphere (Fig-
ure 12(c)).
Recall that the solid angle element dωH projects to an area element on the x-y
plane given by dA = (ωH · N)+ dωH. The area-measure PDF p(x) of the pro-
jected points x on the x-y plane must satisfy p(x)dA = p(ωH)dωH, so p(x) =
p(ωH)/ (ωH · N)+. Thus, since p(ωH) ∝DH(ωH), the area-measure PDF is con-
stant and equal to the inverse area of the projected region.
As shown in Figure 12(b), the projected shape to sample from takes the form of a
half-circle (outlined in green) and a half-ellipse (outlined in red) with semi-major axis
1 and semi-minor axis cos θP = 1/
√
1 + d2. The total area of the projected shape is
therefore A = π
2 (1 + cos θP). On reprojection, the sampling PDF for the direction
ωH is thus given by
p(ωH) = (ωH · N)+
A
=
2 DH(ωH)
1 + 1/
√
1 + d2 .
(27)
(Note that as r →0, d →0, so the PDF reduces to that of cosine-weighted sampling.)
The final sampled direction ωi (Figure 12(d)) is obtained by applying the linear trans-
form of Equation 22, and p(ωi) = D(ωi) is computed according to Equation 23.
A simple algorithm for uniform-sampling this union of a half-circle and half-
ellipse is given by Heitz [2018], which we provide as GLSL code in Listing 3.
7Using the identity given in Equation 17 of the original LTC paper of Heitz et al. [2016].
132


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org

mat3 orthonormal_basis_ltc(vec3 w)
{
float lenSqr = dot(w.xy, w.xy);
vec3 X = lenSqr > 0.0f ? vec3(w.x, w.y, 0.0f) * inversesqrt(lenSqr) : vec3(1,0,0);
vec3 Y = vec3(-X.y, X.x, 0.0f); // cross(Z, X)
return mat3(X, Y, vec3(0, 0, 1));
}
vec4 cltc_sample(vec3 wo_local, float r, float u1, float u2)
{
float a, b, c, d; ltc_coeffs(wo_local.z, r, a, b, c, d);
// Coeffs. of LTC M
float R = sqrt(u1); float phi = 2.0f * pi * u2;
// CLTC sampling
float x = R * cos(phi); float y = R * sin(phi);
// CLTC sampling
float vz = 1.0f / sqrt(d*d + 1.0f);
// CLTC sampling factors
float s = 0.5f * (1.0f + vz);
// CLTC sampling factors
x = -mix(sqrt(1.0f - y*y), x, s);
// CLTC sampling
vec3 wh = vec3(x, y, sqrt(max(1.0f - (x*x + y*y), 0.0f))); // ωH sample via CLTC
float pdf_wh = wh.z / (pi * s);
// PDF of ωH sample
vec3 wi = vec3(a*wh.x + b*wh.z, c*wh.y, d*wh.x + wh.z);
// M ωH (unnormalized)
float len = length(wi);
// ∥M ωH∥= 1/∥M−1 ωH∥
float detM = c*(a - b*d);
// |M|
float pdf_wi = pdf_wh * len*len*len / detM;
// ωi sample PDF
mat3 fromLTC = orthonormal_basis_ltc(wo_local);
// ωi -> local space
wi = normalize(fromLTC * wi);
// ωi -> local space
return vec4(wi, pdf_wi);
}
float cltc_pdf(vec3 wo_local, vec3 wi_local, float r)
{
mat3 toLTC = transpose(orthonormal_basis_ltc(wo_local));
// ωi -> LTC space
vec3 wi = toLTC * wi_local;
// ωi -> LTC space
float a, b, c, d; ltc_coeffs(wo_local.z, r, a, b, c, d);
// Coeffs. of LTC M
float detM = c*(a - b*d);
// |M|
vec3 wh = vec3(c*(wi.x - b*wi.z), (a - b*d)*wi.y, -c*(d*wi.x - a*wi.z)); // adj(M) ωi
float lenSqr = dot(wh, wh);
// |M|∥M−1 ωi∥
float vz = 1.0f / sqrt(d*d + 1.0f);
// CLTC sampling factors
float s = 0.5f * (1.0f + vz);
// CLTC sampling factors
float pdf = detM*detM/(lenSqr*lenSqr) * max(wh.z, 0.0f) / (pi * s);
// wi sample PDF
return pdf;
}



Listing 3. GLSL code for CLTC importance sampling.
The green dashed CLTC curves of variance and maximum throughput weight in
Figure 11 show that this method generates high outliers compared to uniform sam-
pling, which will correspond to fireflies in the render. There is also a slight bias in the
estimator as exhibited in the deviation of the mean throughput weight from 1, since
there are directions where the LTC lobe is zero but the EON lobe is nonzero.
To prevent the variance spikes and bias, we combine the CLTC lobe sampling with
a uniform hemispherical lobe8 via one-sample multiple importance sampling (MIS),
producing the “CLTC + uniform (MIS)” variance curve in solid green in Figure 11.
With MIS, the maximum throughput weight (center) is smoothed and reduced, and
the throughput weight itself (right) is debiased.
The probability of selecting the uniform lobe as a function of θo and roughness
was found via optimization. In practice, we minimized the maximum throughput
weight across µ = cos θo for r = 1, and then fit a polynomial function to the result.9
8This is a form of defensive importance sampling [Owen and Zhou 2000].
9Again using Mathematica’s NonlinearModelFit.
133


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org

vec3 uniform_lobe_sample(float u1, float u2)
{
float sinTheta = sqrt(1.0f - u1*u1); float phi = 2.0f * pi * u2;
return vec3(sinTheta * cos(phi), sinTheta * sin(phi), u1);
}
// Samples (via CLTC) from EON BRDF, given inputs:
//
rho = single-scattering albedo parameter
//
wo_local = direction of outgoing ray (directed away from vertex)
//
r = roughness in [0, 1]
//
u1, u2 = IID uniform random numbers in [0,1]
// Returns vec4(vec3(wi_local), pdf)
vec4 sample_EON(vec3 wo_local, float r, float u1, float u2)
{
float mu = wo_local.z;
float P_u = pow(r, 0.1f) * (0.162925f + (-0.372058f + (0.538233f - 0.290822f*mu)*mu)*mu);
float P_c = 1.0f - P_u;
// Probability of CLTC sample
vec4 wi; float pdf_c;
if (u1 <= P_u) {
u1 = u1 / P_u;
wi = uniform_lobe_sample(u1, u2);
// Sample wi from uniform lobe
pdf_c = cltc_pdf(wo_local, wi.xyz, r); } // Evaluate CLTC PDF at wi
else {
u1 = (u1 - P_u) / P_c;
wi = cltc_sample(wo_local, r, u1, u2);
// Sample wi from CLTC lobe
pdf_c = wi.w; }
const float pdf_u = 1.0f / (2.0f * pi);
wi.w = P_u*pdf_u + P_c*pdf_c;
// MIS PDF of wi
return wi;
}
// PDF corresponding to the above sampling routine
float pdf_EON(vec3 wo_local, vec3 wi_local, float r)
{
float mu = wo_local.z;
float P_u = pow(r, 0.1f) * (0.162925f + (-0.372058f + (0.538233f - 0.290822f*mu)*mu)*mu);
float P_c = 1.0f - P_u;
float pdf_c = cltc_pdf(wo_local, wi_local, r);
const float pdf_u = 1.0f / (2.0f * pi);
return P_u*pdf_u + P_c*pdf_c;
}



Listing 4. GLSL code for importance sampling of the EON model, as in Section 4.
Finally, we augmented this with an additional r0.1 term to smoothly transition to the
Lambertian case as r →0. Listing 4 gives the complete GLSL implementation.
Figure 13 shows how the variance and maximum throughput weight of the al-
gorithm of Listing 4 vary as a function of the roughness parameter r, compared to
regular cosine-weighted sampling (note that the throughput weight is 1 at r = 0 for
both cosine-weighted and CLTC sampling).
As r →0, both methods produce zero variance and throughput weight (since
our algorithm reduces to cosine-weighted sampling in the zero roughness limit). At
nonzero roughness, our method produces both variance and maximum throughput
whose peaks are much lower than the grazing peaks for cosine-weighted sampling.
Figure 14 shows the variance reduction of CLTC sampling versus cosine sampling
in renders at high bounce count and low sample-per-pixel count.
Table 1 shows timings for the various BRDFs discussed, as nanoseconds per
BRDF evaluation or sampling invocation (where the sampling time includes the time
to evaluate the BRDF in the sampled direction also). The profiles were computed by
134


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
0.0
0.2
0.4
0.6
0.8
1.0
1.2
1.4
Output angle 
o
10
3
10
2
10
1
100
Variance of throughput weight
r=1.00 (cos weighted)
r=0.75 (cos weighted)
r=0.50 (cos weighted)
r=0.25 (cos weighted)
r=0.00 (cos weighted)
r=1.00 (CLTC + uniform, MIS)
r=0.75 (CLTC + uniform, MIS)
r=0.50 (CLTC + uniform, MIS)
r=0.25 (CLTC + uniform, MIS)
r=0.00 (CLTC + uniform, MIS)
0.0
0.2
0.4
0.6
0.8
1.0
1.2
1.4
Output angle 
o
100
101
102
Maximum throughput weight
r=1.00 (cos weighted)
r=0.75 (cos weighted)
r=0.50 (cos weighted)
r=0.25 (cos weighted)
r=0.00 (cos weighted)
r=1.00 (CLTC + uniform, MIS)
r=0.75 (CLTC + uniform, MIS)
r=0.50 (CLTC + uniform, MIS)
r=0.25 (CLTC + uniform, MIS)
r=0.00 (CLTC + uniform, MIS)
Figure 13. The effect of the roughness r on the variance (left) and maximum throughput weight
(right) (of 106 samples) of our CLTC (plus MIS with uniform) sampling method, compared to
traditional cosine-weighted sampling.
porting the GLSL implementations of the BRDFs to C++ using the GLM library [G-
Truc Creation 2024] and compiling with maximum optimizations enabled. Timings
were performed on a single thread of an AMD 3970X, averaged over several billion
samples (using random roughness values, albedo values, and input directions).
Unsurprisingly, the Lambert model BRDF is unbeatably fast to evaluate, while
the fullON method is slowest. The exact EON BRDF is about 1.3× faster to evaluate
than fullON, and approximate EON is about 7× faster.
The QON and FON variants are faster to evaluate than EON, but, as discussed,
they suffer from energy loss and artifacts that render them impractical. The CLTC
sampling of the approximate EON model takes roughly twice as long as cosine sam-
pling of the same model (and roughly the same time as cosine sampling of the fullON
model).
However, as discussed above (see Figure 13), the variance reduction of the CLTC
sampling method exceeds a factor of 100 at grazing angles, thus the time to reach a
given noise level will be greatly reduced.
BRDF
Eval (ns)
Cosine Sample (ns)
CLTC Sample (ns)
Lambert
1.4
67.2
—
FON
6.3
67.2
—
QON
6.3
67.4
—
fullON
141.7
211.218
—
EON (approx)
20.8
105.8
217.0
EON (exact)
108.7
193.5
297.0
Table 1. BRDF evaluation and sampling timings.
135


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
Figure 14.
EON model at maximal roughness (r = 1), rendered with traditional cosine-
weighted sampling (left) and our CLTC sampling (right), with 50 samples per pixel and 50
bounces. The variance reduction of CLTC sampling produces a significantly smaller amount of
noise and fireflies than cosine-weighted sampling.
5.
Conclusion
In this paper we have introduced the energy-preserving Oren–Nayar model (or EON),
a new variant of the classic model of Oren and Nayar [1994], that addresses many of
the practical limitations of the original. We consider the EON model to be more prac-
tical than other existing variants of the Oren–Nayar model because it is energy pre-
serving, reciprocal, artifact-free, easy to implement, and efficient to evaluate, making
it a strong candidate for use in production rendering applications.
We also provided a practical importance sampling scheme for this model, based
on a Linearly Transformed Cosine (LTC) lobe.
We introduced Clipped Linearly
Transformed Cosine (CLTC) sampling to prevent negative hemisphere sampling, and
combined this with uniform hemispherical sampling via MIS to achieve a much lower
variance and maximum throughput weight than standard cosine-weighted sampling
(as illustrated in Figure 14).
For these reasons it has been chosen as the rough diffuse model used in the pro-
posed industry standard OpenPBR ¨uber-shader specification [Andersson et al. 2024].
The full source code presented in the listings can be downloaded from GitHub
[Portsmouth et al. 2025].
136


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
Future Work. The overall shape of our new BRDF is influenced by the underlying
assumptions of the Oren–Nayar model. It would be interesting to compare to alterna-
tive physically based models, especially the recent Lambertian sphere [d’Eon 2021]
and VMF diffuse [d’Eon and Weidlich 2024] models, which are based on the scat-
tering from a collection of spherical Lambertian particles. We note here though that,
as far as we are aware, those models are not explicitly energy preserving, are consid-
erably more computationally intensive to evaluate than EON, and do not come with
an importance sampling scheme more sophisticated than cosine sampling. Indeed,
the CLTC sampling scheme developed here could possibly be repurposed to provide
improved importance sampling for these models.
Future refinements to the EON model itself could include better aligning our new
model with an underlying microfacet model. This could allow more physically accu-
rate color shifting by separating the single, double, and higher-order scattering com-
ponents, with a more physically accurate shape for the multiple-scattering lobes.
While this paper focuses on the Oren–Nayar family of diffuse BRDFs, the broader
question of how best to model the appearances of the wide variety of real-world dif-
fuse materials remains open, requiring a balance between fidelity and practical consid-
erations such as usability and computational cost. We encourage additional research
to refine these tradeoffs and further advance physically based diffuse reflectance mod-
eling.
Acknowledgements
We thank Chris Kulla, Eugene d’Eon, Luke Emrose, and Ivo Kondapaneni for helpful
discussions. In several figures we used the Standard Shader Ball asset of Mazzone and
Rydalch [2023]. The dragon of Figure 1 is the Glavenus model by Axolote Gaming
[2022], from myminifactory.com. The model in Figure 4 is the “Mat” model from
Adobe [Marchive 2022].
137


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
References
AKENINE-M ¨OLLER, T., HAINES, E., HOFFMAN, N., PESCE, A., IWANICKI, M.,
AND HILLAIRE, S.
Real-Time Rendering.
A K Peters/CRC Press, fourth edi-
tion, 2018.
URL: https://www.routledge.com/Real-Time-Rendering-Fourth-Edition/
Akenine-Moller-Haines-Hoffman/p/book/9781138627000. 121
ANDERSSON, Z., EDMONDSON, P., GUERTAULT, J., HERUBEL, A., KING, A., KUTZ, P.,
MACHIZAUD, A., PORTSMOUTH, J., SERVANT, F., AND STONE, J. OpenPBR Surface
Specification v1.1. Technical report, Academy Software Foundation (ASWF), 2024. URL:
https://academysoftwarefoundation.github.io/OpenPBR/. 136
AXOLOTE GAMING. Glavenus RPG scale fan-art. MyMiniFactory, 2022. URL: https://www.
myminifactory.com/object/3d-print-glavenus-rpg-scale-fan-art-224500. 137
D’EON, E. An analytic BRDF for materials with spherical Lambertian scatterers. In EGSR21:
32nd Eurographics Symposium on Rendering, pages 153–161. Eurographics Association,
2021. URL: https://doi.org/10.1111/cgf.14348. 137
D’EON, E. AND WEIDLICH, A. VMF diffuse: A unified rough diffuse BRDF. Computer
Graphics Forum, 43(4), 2024. URL: https://doi.org/10.1111/cgf.15149. 137
FUJII, Y. A tiny improvement of Oren–Nayar reflectance model. Mimosa Pudica, 2013.
URL: https://mimosa-pudica.net/improved-oren-nayar.html. 118, 119, 121, 123
G-TRUC CREATION. OpenGL Mathematics (GLM). GitHub repository, 2024. URL: https:
//github.com/g-truc/glm. 135
GEORGIEV, I., IZE, T., FARNSWORTH, M., MONTOYA-VOZMEDIANO, R., KING, A.,
LOMMEL, B. V., JIMENEZ, A., ANSON, O., OGAKI, S., JOHNSTON, E., HERUBEL,
A., RUSSELL, D., SERVANT, F., AND FAJARDO, M.
Arnold: A brute-force produc-
tion path tracer. ACM Transactions on Graphics, 37(3):32:1–32:12, August 2018. URL:
https://doi.org/10.1145/3182160. 118
GRITZ, L., STEIN, C., KULLA, C., AND CONTY, A. Open Shading Language. In ACM
SIGGRAPH 2010 Talks, SIGGRAPH ’10, page 33:1, New York, 2010. Association for
Computing Machinery. URL: https://doi.org/10.1145/1837026.1837070. 118
HEITZ, E. Sampling the GGX distribution of visible normals. Journal of Computer Graphics
Techniques (JCGT), 7(4):1–13, November 2018. URL: http://jcgt.org/published/0007/04/
01/. 132
HEITZ, E., DUPUY, J., HILL, S., AND NEUBELT, D. Real-time polygonal-light shading
with linearly transformed cosines. ACM Transactions on Graphics (SIGGRAPH ’16), 35
(4):41:1–41:8, 2016. URL: https://doi.org/10.1145/2897824.2925895. 129, 130, 132
HILL, S. A multi-faceted exploration (Part 2). Self Shadow, June 4, 2018. URL: https:
//blog.selfshadow.com/2018/06/04/multi-faceted-part-2/. 126
JAKOB, W., D’EON, E., JAKOB, O., AND MARSCHNER, S. A comprehensive framework for
rendering layered materials. ACM Transactions on Graphics (Proceedings of SIGGRAPH),
33(4):118:1–118:14, July 2014. URL: https://doi.org/10.1145/2601097.2601139. 126
138


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
KETTNER, L., RAAB, M., SEIBERT, D., JORDAN, J., AND KELLER, A. The Material Defi-
nition Language. In Proceedings of the Third Workshop on Material Appearance Modeling:
Issues and Acquisition, MAM ’15, page 1–4, Goslar, DEU, 2015. Eurographics Associa-
tion. URL: https://doi.org/10.2312/mam.20151195. 118
KULLA, C. AND CONTY, A. Revisiting physically based shading at Imageworks. In ACM
SIGGRAPH 2017 Courses, Physically Based Shading in Theory and Practice, pages 7:1–
7:8. Association for Computing Machinery, 2017. URL: https://doi.org/10.1145/3084873.
3084893. 125, 126
MARCHIVE, M. MAT mesh. Adobe Assets, 2022. URL: https://substance3d.adobe.com/
community-assets/assets/b06197ce339fe70d12998919945e39e964141f29. 137
MAZZONE, A. AND RYDALCH, C. Standard shader ball: A modern and feature-rich render
test scene. In SIGGRAPH Asia 2023 Technical Communications, pages 14:1–14:3. Asso-
ciation for Computing Machinery, 2023. URL: https://doi.org/10.1145/3610543.3626181.
137
OREN, M. AND NAYAR, S. K. Generalization of Lambert’s reflectance model. In Proceed-
ings of the 21st Annual Conference on Computer Graphics and Interactive Techniques,
pages 239–246. Association for Computing Machinery, 1994. URL: https://doi.org/10.
1145/192161.192213. 117, 118, 119, 120, 121, 136
OWEN, A. AND ZHOU, Y. Safe and effective importance sampling. Journal of the American
Statistical Association, 95(449):135–143, 2000. ISSN 01621459, 1537274X. URL: http:
//www.jstor.org/stable/2669533. 133
PORTSMOUTH, J., KUTZ, P., AND HILL, S. EON-diffuse GitHub repository, 2025. URL:
https://github.com/portsmouth/EON-diffuse. 136
SMYTHE, D. AND STONE, J. MaterialX: An open standard for network-based CG object
looks. Technical Report Specification v1.36, Academy Software Foundation, 2018. URL:
https://materialx.org/assets/MaterialX.v1.36.Spec.pdf. 118
ZELTNER, T., BURLEY, B., AND CHIANG, M. J.-Y. Practical multiple-scattering sheen
using linearly transformed cosines. In ACM SIGGRAPH 2022 Talks, pages 7:1–7:2. Asso-
ciation for Computing Machinery, 2022. URL: https://doi.org/10.1145/3532836.3536240.
130
A.
Albedo inversion
For color matching purposes, it can be helpful to have a map from some desired observed
color C (i.e., albedo), in some simple configuration like normal incidence view with a white
skydome, to the ρ parameter which achieves that. We provide formulas for this here.
According to Eqn. 20, the total directional albedo of the EON model is
EEON(ω) = ρ(1 −ρ) ˆEF(ω) + ρ⟨ˆEF⟩
(1 −ρ) + ρ⟨ˆEF⟩
,
(28)
139


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
where the normalized directional and average albedos of the FON model, ˆEF and ⟨ˆEF⟩are
defined in Eqns. 12 and 15. At normal incidence we have (with α = 1
2 −
2
3π, β = 2
3 −
28
15π)
ˆEF(N)
=
1/(1 + αr) ,
⟨ˆEF⟩
=
(1 + βr)/(1 + αr) .
(29)
Solving EEON(N) = C for the ρ that generates the desired color viewed at normal incidence
using the quadratic formula gives
ρ = 1
2A

−B +
p
B2 + 4AC

,
(30)
where
A
=
⟨ˆEF⟩−ˆEF(N) ≥0
B
=
ˆEF(N) + C

1 −⟨ˆEF⟩

≥0 .
(31)
At low roughness parameter r, both ˆEF(N), ⟨ˆEF⟩→1, thus A →0 producing a divergence.
This can be avoided by switching at low-r to the Taylor approximation ρ = C(B2−AC)/B3
(or simply ρ = C, the low-r limit). A useful approximation for this normal-incidence case is
(with < 0.3% error)
ρ ≈C + 0.258831 (0.98995 −C) Cr .
(32)
If instead we constrain the average albedo, i.e. set ⟨EEON⟩= C, then we obtain the
solution
ρ =
C
C + ⟨ˆEF⟩(1 −C)
.
(33)
A useful approximation for this average albedo case is (again with < 0.3% error)
ρ ≈C + 0.189468 (1 −C) Cr .
(34)
These formulas and their accuracy are illustrated in Figure 15.
0.0
0.2
0.4
0.6
0.8
1.0
Normal-incidence albedo EEON(N)
0.0
0.2
0.4
0.6
0.8
1.0
EON  parameter
r=0.00
r=0.50
r=1.00
0.0
0.2
0.4
0.6
0.8
1.0
Average albedo EEON
0.0
0.2
0.4
0.6
0.8
1.0
EON  parameter
r=0.00
r=0.50
r=1.00
Figure 15. The ρ parameter required to achieve a desired color viewed at normal incidence
(left) or as an average albedo (right), as a function of roughness r. The black lines are the
exact solutions, while the dashed colored lines show the approximations given in the text.
140


---

Journal of Computer Graphics Techniques
EON: A Practical Energy-Preserving Rough Diffuse BRDF
Vol. 14, No. 1, 2025
http://jcgt.org
Author Contact Information
Jamie Portsmouth
jamports@mac.com
Peter Kutz
peter.kutz@gmail.com
Stephen Hill
steve@selfshadow.com
Jamie Portsmouth, Peter Kutz, and Stephen Hill, EON: A Practical Energy-Preserving Rough
Diffuse BRDF, Journal of Computer Graphics Techniques (JCGT), vol. 14, no. 1, 116–139,
2025
http://jcgt.org/published/0014/01/06/
Received:
2024-07-12
Recommended:
2024-11-21
Corresponding Editor:
Christophe Hery
Published:
2025-03-31
Editor-in-Chief:
Marc Olano
© 2025 Jamie Portsmouth, Peter Kutz, and Stephen Hill (the Authors).
The Authors provide this document (the Work) under the Creative Commons CC BY-ND
3.0 license available online at http://creativecommons.org/licenses/by-nd/3.0/. The Authors
further grant permission for reuse of images and text from the first page of the Work, provided
that the reuse is for the purpose of promoting and/or summarizing the Work in scholarly
venues and that any reuse is accompanied by a scientific citation to the Work.
141
