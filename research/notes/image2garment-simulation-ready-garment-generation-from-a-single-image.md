---
title: 'Image2Garment: Simulation-Ready Garment Generation from a Single Image'
id: image2garment-simulation-ready-garment-generation-from-a-single-image
tags:
- tecidos-espessura-rigidez-2bf9b8
created: '2026-12-29T09:56:23.745878Z'
source: https://arxiv.org/pdf/2601.09658
source_domain: arxiv.org
fetched_at: '2026-12-29T09:56:23.739879Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: institutional
content_type: paper
deprecated: false
raw_file: raw/image2garment-simulation-ready-garment-generation-from-a-single-image.pdf
doi: arXiv:2601.09658
---

Image2Garment: Simulation-Ready Garment Generation from a Single Image
Selim Emir Can1*
Jan Ackermann1*
Kiyohiro Nakayama1
Ruofan Liu1,3
Tong Wu1
Yang Zheng1
Hugo Bertiche2
Menglei Chai2
Thabo Beeler2
Gordon Wetzstein1
1Stanford University
2Google
3Institute of Science Tokyo
Figure 1. Image2Garment predicts a sewing pattern and physical fabric parameters in parallel from a single image. We combine these
predictions to simulate the garment on a moving body.
Abstract
Estimating fabric mechanics from a single image is chal-
lenging because visually similar fabrics can behave differ-
ently and paired image–physics data are scarce. We in-
troduce Image2Garment, a framework that predicts sewing
patterns and physical fabric parameters in parallel without
per-garment inverse optimization. We fine-tune a sewing-
pattern generator on photorealistic edits of synthetic ren-
ders using the original geometry labels.
In parallel, a
vision–language model predicts the dominant fiber, fabric
structure, and fabric family. A tabular foundation model
maps these attributes to 18 simulator parameters. We intro-
duce the I2G-Attributes and I2G-Mechanics datasets and
the I2G-Dynamics benchmark for garment simulation. Our
model achieves the highest accuracy among the evaluated
methods on all three fabric attributes. Fine-tuning reduces
squared Chamfer distance by 41.9% relative to the origi-
nal GarmentParticles model on held-out edits. With sewing
patterns fixed, our predicted parameters yield more accu-
rate simulations on I2G-Dynamics than either a fixed ma-
terial or ChatGarment’s predictions. The project website is
at https://image2garment.github.io/.
1. Introduction
Generating simulation-ready garments from visual observa-
tions is increasingly important for applications in virtual re-
*Equal contribution.
ality, gaming, and fashion design. Although recent methods
can recover physical fabric properties, they typically rely
on multi-view capture setups [27, 67, 85] or manual mate-
rial measurement [36, 71], both of which are labor-intensive
and impractical outside controlled environments.
While
single-image inference would be an accessible alternative,
estimating a garment’s physical properties (e.g., stretch and
bend stiffness, density, damping) from a single photograph
remains challenging due to limited viewpoints, ambiguous
drape cues, and the lack of direct supervision.
Recent progress in single-image garment generation,
driven by fine-tuning vision–language models (VLMs) and
diffusion models, has enabled substantial improvements in
predicting garment geometry and appearance [11, 59, 86].
However, some of these models are trained only on ren-
dered sewing-pattern data [53, 59], creating an appearance
gap when they are applied to real photographs.
More-
over, most of these methods predict only garment geome-
try and neglect the physical parameters necessary for faith-
ful simulation [59, 86], or assign them from a few prede-
fined material presets [11] (see Fig. 2). Several methods
that optimize physical parameters via differentiable simula-
tion [27, 52, 67, 85] require multi-view inputs, involve slow
iterative optimization, and are typically restricted to simple
garment categories, making them impractical for real-world
deployment. Training a model to predict both garment ge-
ometry and physical parameters directly from a single im-
age is difficult because few images have both types of anno-
arXiv:2601.09658v5  [cs.CV]  27 Dec 2026


---

tation. We therefore address two problems: robustly recon-
structing garment geometry from realistic inputs and esti-
mating simulator parameters without paired image–physics
supervision.
Evaluating garment reconstruction on real photographs
is difficult. Existing datasets provide 3D scans of clothed
people [72], but the scans capture garments worn by in-
dividuals with different body shapes. Reconstructions are
typically draped on a standard body, so differences in body
shape and fit can obscure differences in reconstruction qual-
ity. Sewing-pattern datasets such as GarmentCodeData [41]
provide exact geometry labels for synthetic renders. We
generate photorealistic edits of these renders and filter them
for consistency with the original garment construction. We
retain the original sewing patterns and 3D meshes as super-
vision for accepted edits.
For the second problem, we use interpretable fabric at-
tributes to connect images to physical parameters. Online
catalogs pair garment photographs with vendor-provided
fiber compositions, from which we derive the dominant
fiber, and with attributes such as fabric family and structure
type. These attributes allow us to learn the mapping to sim-
ulator parameters from a relatively small collection of mea-
sured fabrics without corresponding garment photographs.
Our system predicts geometry and physics in parallel.
For geometry, we fine-tune an image-conditioned Garment-
Particles model [60] on the edited renders. For physics,
we use two stages. A fine-tuned vision–language model
first predicts fabric attributes from a localized garment crop,
after which a tabular foundation model [25] maps these
attributes to the full simulator parameter vector. Neither
branch requires paired image–physics training data or per-
garment inverse optimization.
In summary, our contributions are:
• A framework that reconstructs sewing patterns and es-
timates physical fabric parameters from a single image
without per-garment inverse optimization.
• An interpretable image-to-physics factorization enabled
by two new datasets. I2G-Attributes pairs retail images
with fabric attributes, and I2G-Mechanics links them to
measured simulator parameters.
• A pipeline for editing synthetic renders and checking their
consistency with the source garments. We use it to fine-
tune a garment generator and build the I2G-Dynamics
benchmark for evaluating garment dynamics with known
sewing patterns and physical parameters.
2. Related Work
2.1. Garment Reconstruction and Generation
Several methods [3, 4, 10, 21, 35, 39, 83] reconstruct gar-
ment geometry from videos, multi-view images, or point
clouds. These methods generally do not estimate the phys-
100% Wool, Knit,
Fleece
70% Cork 30% Cotton,
Knit, Lace
100% Polyester,
Woven, Twill
Random Physics
Params.
Figure 2. Effect of fabric parameters on garment dynamics.
We show the final frame of the same jump from identical initial
conditions using three fabrics (wool, cork–cotton, and polyester)
and one random set of parameters. The resulting folds and silhou-
ettes illustrate how material properties affect garment deformation.
ical material parameters required for cloth simulation. Us-
ing inverse rendering and inverse physics, other approaches
[27, 44, 61, 67, 85] optimize both the garment geometry
and its physical parameters. However, they require studio-
quality videos as input, making these methods impractical
for casual users.
More recently, generative models have enabled single-
image-to-garment generation. Works such as [5, 30, 32, 34,
42, 68, 76, 77] generate 3D meshes of garments fused with
humans, requiring post-processing to separate the garment
from the human mesh. Others [16, 48, 49, 58, 65] model
the human mesh separately from the garment, but still lack
the necessary physics parameters for simulation. Another
line of work [11, 29, 33, 46, 50, 53, 55, 59, 70, 79, 86]
directly generates the sewing pattern—a CAD represen-
tation of garments—from a single image by training on
sewing pattern datasets [40, 41]. Sewing patterns explic-
itly represent flat panels and their stitching relationships,
making them well suited for cloth simulation. However,
physical material parameters generally need to be speci-
fied separately. ChatGarment [11] partially addresses this
by prompting GPT-4o in a zero-shot setting to select a pre-
defined material class and rescale its simulator parameters.
We follow the same idea, but fine-tune the VLM on vendor-
labeled retail images and learn the mapping to simulator
parameters from measured fabrics. Dress-1-to-3 [51] in-
stead estimates global stretching and bending stiffness from
a single image through per-garment inverse optimization,
which requires a differentiable simulator and renderer. Our
method requires neither for parameter estimation.
2.2. Estimating Physics from Images and Videos
Estimating physics from visual observations has become an
increasingly important topic in computer vision [6, 7, 12,
18, 23, 26, 37, 43, 45, 73–75, 80, 82]. Several works have
also attempted to obtain physics parameters for garments
from visual data [8, 9, 20, 27, 47, 51, 52, 57, 62, 67, 69, 81,
85]. Among learning-based approaches, Yang et al. [78] re-
cover cloth material from video by routing the prediction
through discrete material classes, and Rodriguez-Pardo et


---

Single
Image
Target-aware Cropping
Person & pose
Keypoint R-CNN
Garment localization
Grounding DINO
Detail crop
SAM sleeve/panel
(outerwear only)
Fabric
Attribute
Estimator
Qwen3.5-9B
Fabric
Attributes
Structure
Fabric family
Physics
Param.
Estimator
TabPFN
Physics
Parameters
Bending bias
Bending weft
Bending warp
Stretch weft
Stretch warp
Shear
Buckling ratio
Image-to-
Garment
Generator
GarmentParticles
Sewing Pattern
Human Mesh
Draping
+
Simulation
Output Animation
Dominant
Material
Figure 3. Overview of the Image2Garment pipeline. From a single image, we generate the garment sewing pattern using a GarmentPar-
ticles model fine-tuned on photorealistic edits of synthetic renders. In parallel, a fine-tuned Qwen3.5-9B model predicts the dominant fiber,
structure type, and fabric family from a localized crop. TabPFN [25] maps these attributes to 18 physical parameters, a subset of which is
shown. Given a target body and motion sequence, we use the predicted pattern and parameters to drape and animate the garment.
al. [66] capture fabric mechanics from depth images and
simulate cloth using the estimated parameters. However,
most of these methods require strong visual supervision
with multi-view, video, or depth setups, and many are not
compatible with established cloth simulators.
High-quality estimation of garment physical param-
eters has been studied primarily in controlled settings.
Wang et al. [71] fit elastic models from measurements of
real fabric samples, and Bhat et al. [9] estimate param-
eters by matching simulated dynamics to video observa-
tions. Subsequent work refines these approaches, includ-
ing woven-fabric models [15], friction estimation [64], and
differentiable-physics pipelines using multi-view or depth
data [24, 84, 85]. These methods achieve high fidelity but
depend on specialized capture setups. A complementary
line of work instead exploits the standardized information
printed on commercial garment tags. Dominguez-Elvira et
al. [17] regress fabric mechanics from such tag metadata, or
from a flat image of the fabric when its family is unknown,
and Ju et al. [36] combine tag information with a physical
Cusick drape test to recover cloth simulation parameters.
Fashion-specific vision-language models such as Fashion-
CLIP [13] learn product concepts from retail image–text
pairs, but do not connect them to physical parameters. Our
physics stage builds on the metadata-to-mechanics template
of [17], but neither the tag nor a flat fabric sample is ob-
served: we predict the attributes from a single RGB image
of a worn garment.
3. Method
3.1. Problem Formulation and Overview
We represent a simulation-ready garment as G = (S, θ),
where S denotes the sewing pattern, including panel geom-
etry, transformations, and stitches, and θ contains the physi-
cal fabric parameters. Given a single RGB image I, we aim
to estimate G. The resulting draped mesh M also depends
on the target body B:
M = Drape(S, θ, B).
(1)
Paired image–physics measurements are scarce, and fab-
rics with different mechanical properties can look similar in
a static image. We introduce an intermediate representation
Z = (mdom, s, f) comprising the dominant fiber mdom,
structure type s, and fabric family f. We assume that the
sewing pattern and physical parameters are conditionally in-
dependent given the image and that the physical parameters
are conditionally independent of the image given Z. Under
these assumptions,
p(S, θ | I) = p(S | I)
∑︂
z
p(θ | z) p(Z = z | I).
(2)
This factorization motivates two parallel branches (Fig. 3).
A geometry generator g predicts the sewing pattern from
the image. In the physics branch, we approximate the sum
in Eq. (2) by using a single attribute tuple decoded greed-
ily by a vision–language model h from a target-aware crop
c(I). We then regress the physical parameters:
ˆS = g(I),
ˆZ = h(c(I)),
ˆθ = TabPFN
(︂
enc( ˆZ); DI2G-Mechanics
)︂
.
(3)
Here, enc converts attributes into tabular features and
DI2G-Mechanics is our table of measured fabrics. We use both
predictions to drape and animate the garment.
3.2. Dataset Curation
We use a separate dataset for each stage of the physics
branch. For geometry training data, see Sec. 3.3.


---

GT pattern
GCDv2 garment
Photorealistic edit
Qwen-Image-Edit
new wearer,
fabric, print
Qwen3-VL audit
↔
✓lower type
✓sleeves
✓length
✓silhouette
✓safe pair
↔
GCDv2 tags
skirt
2 sleeves
✓lower type
✓sleeves
✗hooded garments removed
✓Accepted
Geometry training data
+
✗Rejected
Figure 4.
Appearance adaptation and consistency checks.
Qwen-Image-Edit changes the wearer and fabric appearance while
aiming to preserve the original garment construction.
Qwen3-
VL checks each edit against its source render and independently
against the structural tags of the GCDv2 garment. We exclude
hooded garments and pair accepted edits with the original sewing
patterns and particle targets to fine-tune GarmentParticles. The
ground-truth pattern is shown for reference only; it is not an input.
I2G-Attributes.
The dataset pairs 23,259 retail images of
people wearing garments with vendor-provided fiber com-
position, fabric family, and structure type annotations. We
preserve exact fiber percentages as source metadata, nor-
malize fiber aliases, and identify the dominant fiber from
the fiber shares pj as mdom = arg maxj pj.
We pre-
dict the dominant fiber because precise fiber proportions
are difficult to infer from a single photograph. We select
a curated subset of 2,355 examples from I2G-Attributes
to train and evaluate the vision–language model, as de-
scribed in Sec. 3.4. The source distribution is dominated by
polyester and cotton, consistent with global fiber production
statistics [19, 22].
I2G-Mechanics.
We use this dataset to learn the mapping
from fabric metadata to simulator parameters. For each of
1,361 digitized fabrics, we pair the full fiber composition,
fabric family, and structure type with 18 measured phys-
ical parameters. These include buckling ratios, buckling
stiffness, bending stiffness, shear stiffness, stretch stiffness,
areal density, and thickness. For direction-dependent prop-
erties, we retain separate measurements along the relevant
warp, weft, and bias directions. These measurements let us
train the physics estimator without corresponding garment
photographs. The supplementary material provides fabric
labels, parameter definitions, and distributions.
3.3. Garment Geometry Estimation
We build on the image-conditioned GarmentParticles model
trained on GarmentCodeData-v2 (GCDv2) [41]. Its first
stage generates a variable-length set of 2D–3D garment par-
ticles from an image. The particle-to-edge stage then recov-
ers panel boundaries, transformations, and stitches to form
the sewing pattern ˆS. We adapt the model to the appearance
of catalog photographs while retaining the original geome-
try labels.
Appearance adaptation and filtering.
For each GCDv2
garment, we use an image-editing model (Qwen-Image-
Edit) to transform the synthetic front-view render into a
photorealistic full-body catalog image. The prompt varies
the wearer, material appearance, colors, and fabric print
while requiring the edit to preserve garment type, silhou-
ette, length, sleeves, waistband, neckline, and panel con-
struction. Each edited image is paired with the garment
particles and sewing pattern of the original synthetic ren-
der. An overview is shown in Fig. 4.
To identify edits that depart from the original construc-
tion, we use Qwen3-VL to perform both a pairwise com-
parison with the source render and an independent analysis
of visible garment attributes. We retain an edit only when
the audits agree on lower-garment type, sleeve construction,
length, and silhouette, and we remove hooded garments be-
cause their edited geometry is frequently ambiguous. This
yields 26,472 training pairs and 216 held-out test pairs. We
use the edited images only as conditioning inputs and keep
the original GCDv2 geometry labels.
Fine-tuning on edited renders.
We initialize our model
from the released GCDv2 checkpoint and fine-tune its
particle generation stage on the curated pairs.
The DI-
NOv2 image encoder and the second-stage edge model
remain frozen, while the diffusion backbone and image-
conditioning projection are updated with the original flow-
matching objective. We disable text conditioning and train
only from front views. Further optimization and distributed-
training details are reported in the supplementary material.
3.4. Fabric Attribute Estimation
The fabric attribute estimator predicts the three attributes
in Z. Exact fiber proportions are difficult to infer visually,
and retail listings rarely provide fabric density or thickness.
This triplet captures key descriptors used to estimate fabric
mechanics [17]. We standardize material and fabric family
labels (e.g., organic cotton to cotton and cord to corduroy).
Our fixed vocabulary includes 11 dominant materials, three
structure types, and 40 fabric families.


---

(a) Input
(b) Localization
(c) Crop
Figure 5. Target-aware fabric cropping. The retail input con-
tains an open corduroy jacket over a visually similar inner shirt
and trousers. Our pipeline detects the primary person and pose
(cyan), localizes the target jacket (magenta), segments the visible
outer layer with SAM (purple), and selects a high-purity sleeve
patch (green). The resulting crop preserves fine corduroy structure
while excluding the inner garment; this crop is passed to Qwen3.5-
9B for fabric attribute estimation.
Target-aware fabric cropping.
Retail photographs often
contain multiple garments, while the texture cues needed
for Z occupy only a small image region. We first detect
the primary person with a COCO-pretrained Keypoint R-
CNN [28], then use Grounding DINO [54] to localize the
target product within the person box. For garments other
than open outerwear, we extract a rectangular detail crop.
For open outerwear, SAM [38] separates the outer layer and
selects a sufficiently pure sleeve or front-panel patch, avoid-
ing the inner shirt and similarly colored trousers. Pose, res-
olution, localization, sharpness, and mask-purity checks re-
move crops that do not clearly show the fabric. An accepted
open-outerwear example is shown in Fig. 5; the complete
crop and audit policy is given in the supplement.
Vision-language model fine-tuning.
We formulate joint
prediction of the three attributes as constrained generation.
Given one garment crop and a fixed instruction, Qwen3.5-
9B [63] emits a compact JSON object with the keys
dominant material, structure, and family. We
adapt the visual and language paths with LoRA [31]. The
2,355 curated I2G-Attributes crops are divided into 1,864
training, 255 validation, and 236 held-out examples, strat-
ified on the joint attribute label, with no oversampling.
We evaluate the checkpoint at training step 300. At infer-
ence, we automatically detect and crop the garment, decode
greedily with thinking disabled, validate the JSON against
the fixed vocabulary, and pass ˆZ to the physics stage. Op-
timization settings are reported in the supplementary mate-
rial.
3.5. Physics Parameter Estimation
We estimate physical parameters by tabular regression. On
I2G-Mechanics, the joint fabric attribute label explains an
estimated 51% of the variance across the 18 parameters on
average (mean ω2 = 0.51). We use the training split as
context for TabPFN-2.5 [25]. Each record pairs 35 features
(33 fiber percentages, structure type, and fabric family) with
the 18 physical parameters.
The context records contain full fiber compositions,
whereas Qwen3.5-9B predicts only the dominant fiber. For
the query record, enc assigns 100% to that fiber and zero
to all others, then appends the predicted structure type and
family. This approximation discards information about sec-
ondary fibers. We compare TabPFN with random forest,
MLP, and SVR regressors in Tab. 6. Finally, we assign ˆθ
to the predicted sewing pattern ˆS and use a cloth simula-
tor [40] to drape and animate the garment on a target body.
4. Experiments
Our experiments address four questions. First, can a vision-
language model recover fabric attributes from retail images
of worn garments? Second, does fine-tuning on edited ren-
ders improve sewing-pattern reconstruction on held-out ed-
its? Third, with the sewing pattern fixed, do predicted ma-
terial parameters yield more accurate dynamics than assign-
ing every garment the most common I2G-Mechanics mate-
rial? Finally, do the improvements in geometry and physics
prediction translate into more accurate end-to-end garment
simulations?
Evaluation data.
We evaluate fabric attribute estima-
tion on the 236-image I2G-Attributes test set (Sec. 3.4)
and geometry reconstruction on 216 held-out edited ren-
ders (Sec. 3.3). For end-to-end evaluation, we introduce
I2G-Dynamics, which comprises 40 garment–material pairs
spanning 36 distinct GarmentCodeData garments and 12
material classes. We simulate each pair on the mean SMPL
body for three motions (jumping jack, joyful jump, and
hit reaction), using the original sewing pattern and mea-
sured parameters from I2G-Mechanics as ground truth.
We generate each input image from the synthetic render
and a reference photograph of the closest matching fabric
(see Sec. S3.1).
Baselines.
Few methods predict both a sewing pattern and
simulator physics parameters from a single image. Dress-1-
to-3 [51] is the closest, but it requires a differentiable simu-
lator and renderer, and its code is unavailable. We therefore
compare against two single-image sewing-pattern estima-
tors: AIpparel [59], which generates panels and stitches au-
toregressively, and ChatGarment [11], which emits a para-
metric garment program and assigns physics with a rule-
based material prediction. We evaluate ChatGarment with
its own physics and both methods with the most common
I2G-Mechanics material (AIpparel* and ChatGarment*).


---

Table 1. Fabric-attribute estimation. We compare FashionCLIP, base and fine-tuned Qwen3.5-9B, and GPT-5.4 Mini on the 236-image
I2G-Attributes test set. Full uses the uncropped product image and Crop uses our target-aware fabric crop. We report per-attribute accuracy
and macro-F1 and joint exact-match accuracy across all three attributes. All values are percentages. Bold marks the best result.
Dominant Material
Structure Type
Fabric Family
Joint Exact
Method
Input
Acc.
Macro-F1
Acc.
Macro-F1
Acc.
Macro-F1
Acc.
FashionCLIP [13]
Full
23.30
21.50
63.10
61.40
28.80
25.20
5.10
Base Qwen3.5-9B
Full
39.83
24.46
77.54
75.92
37.29
32.50
15.68
Base Qwen3.5-9B
Crop
37.71
23.23
76.27
74.56
34.32
30.17
16.10
GPT-5.4 Mini
Full
50.85
37.02
77.54
76.82
51.27
44.19
26.69
Ours (Qwen3.5-9B) Crop
54.24
44.70
83.90
83.21
62.71
54.76
39.83
Figure 6. Qualitative comparison of garment simulations. The leftmost column shows the single input image; the remaining columns
compare each method and the ground truth at one frame of the motion. Our method better preserves both garment construction and
material-dependent folds, while competing methods exhibit incorrect topology, collapsed pieces, or implausible draping.
We ablate geometry adaptation and physics estimation sep-
arately in Tab. 2 and Tab. 4, respectively.
Metrics.
We report accuracy and macro-F1 for each fab-
ric attribute and joint exact-match accuracy for all three. We
report normalized mean absolute error (NMAE) over all 18
physics parameters, normalizing each absolute error by the
corresponding parameter’s range on the I2G-Mechanics test
set. We evaluate geometry using squared Chamfer distance
(CD) between garment particles and the additional metrics
in Tab. 2. For each simulated frame, we compute mesh CD
and voxelized intersection over union (IoU) against the ref-
erence mesh. We report frame averages in Tabs. 3 and 4,
multiplying CD by 104 and expressing IoU as a percentage.
4.1. Quantitative Comparison
We compare our fine-tuned Qwen3.5-9B against Fashion-
CLIP, GPT-5.4 Mini, and the base Qwen3.5-9B using full


---

Table 2.
Garment geometry reconstruction on appearance-
adapted renders.
We compare the released GarmentParticles
model with our fine-tuned model on 216 held-out renders. CD
denotes squared Chamfer distance between 3D garment particles
(cm2). We compute RMSE as
√
CD for each garment before aver-
aging (cm). Aligned CD measures shape error after centroid align-
ment (cm2), while Cent. measures centroid displacement (cm).
Bold denotes the better result.
Method
CD↓
RMSE↓Aligned CD↓Cent.↓
GarmentParticles 16.831
3.532
12.313
7.465
Ours
9.777
2.801
8.526
5.167
Rel. reduction
41.9%
20.7%
30.8%
30.8%
images or target-aware crops.
As shown in Tab. 1, our
model achieves the highest accuracy and macro-F1 for all
three attributes and the highest joint exact-match accuracy.
For garment geometry reconstruction,
our adapted
model reduces CD by 41.9% and centroid-aligned CD
by 30.8% relative to the released GarmentParticles check-
point, improving both global placement and reconstructed
shape (Tab. 2).
On all 40 I2G-Dynamics samples, Image2Garment
achieves an average CD of 46.10, compared with 136.64
for ChatGarment and 140.03 for ChatGarment* (Tab. 3).
Our method also achieves 23.4% IoU and the lowest aver-
age physics NMAE (0.039). AIpparel* produces drapeable
sewing patterns for 26 of the 40 samples and achieves an
average CD of 90.15 on this subset.
4.2. Qualitative Comparison
Figure 6 illustrates the limitations of both baselines. AIp-
parel* sometimes merges separate garment pieces or omits
sleeves, altering the silhouette. ChatGarment* generally re-
covers the overall shape but misses details such as sleeve
length, neckline shape, and skirt fit. Both baselines exhibit
discrepancies in fold structure and garment motion that may
arise from errors in geometry, physical parameters, or both.
Image2Garment more closely reproduces the reference sil-
houettes and folds in these examples. Comparisons for each
motion sequence appear in the supplementary material and
on the project website.
4.3. Ablations
Target-aware fabric cropping.
For base Qwen3.5-9B,
cropping increases joint exact-match accuracy from 15.68%
to 16.10% but decreases accuracy and macro-F1 for each in-
dividual attribute (Tab. 1). On the same crops, fine-tuning
improves dominant fiber, structure, and family accuracy by
16.53, 7.63, and 28.39 percentage points, respectively, and
raises joint exact-match accuracy from 16.10% to 39.83%.
Figure 7. Effect of predicted physical parameters. For the same
ground-truth sewing patterns, our predictions reproduce the refer-
ence folds and drape more closely than the most common material
in I2G-Mechanics.
Table 3.
End-to-end simulation on I2G-Dynamics.
Starred
methods use the most common I2G-Mechanics material.
AIp-
parel* scores cover only its 26 drapeable samples. All other rows
cover all 40. Bold and underlining indicate the best and second-
best values.
Sequence
Method
NMAE↓
CD↓
IoU↑
Jumping Jack
AIpparel*
0.122
89.06
17.5
ChatGarment
0.051
131.10
18.4
ChatGarment*
0.117
127.44
18.5
Image2Garment
0.039
55.11
20.9
Joyful Jump
AIpparel*
0.122
104.76
18.3
ChatGarment
0.051
130.29
19.4
ChatGarment*
0.117
130.17
19.2
Image2Garment
0.039
52.29
23.0
Hit Reaction
AIpparel*
0.122
76.63
21.2
ChatGarment
0.051
148.53
22.3
ChatGarment*
0.117
162.48
21.8
Image2Garment
0.039
30.91
26.4
Average
AIpparel*
0.122
90.15
19.0
ChatGarment
0.051
136.64
20.0
ChatGarment*
0.117
140.03
19.8
Image2Garment
0.039
46.10
23.4
Physical parameters.
With ground-truth sewing patterns
fixed, our method achieves the lowest average CD (22.19,
compared with 24.05 for ChatGarment and 29.90 for the
most common material) and the highest IoU (34.1%)
(Tab. 4). Figure 7 shows the differences in folds and hem
position.


---

Table 4. Physical parameters with sewing patterns fixed. All 40
samples use ground-truth patterns. The fixed material is the most
common in I2G-Mechanics. Bold marks the best results.
Sequence
Method
NMAE↓
CD↓
IoU↑
Jumping Jack
Fixed material
0.117
42.27
26.5
ChatGarment
0.051
34.36
27.4
Image2Garment
0.039
31.83
28.4
Joyful Jump
Fixed material
0.117
32.23
34.1
ChatGarment
0.051
24.93
35.5
Image2Garment
0.039
23.02
37.2
Hit Reaction
Fixed material
0.117
15.19
34.1
ChatGarment
0.051
12.87
35.7
Image2Garment
0.039
11.71
36.7
Average
Fixed material
0.117
29.90
31.6
ChatGarment
0.051
24.05
32.9
Image2Garment
0.039
22.19
34.1
Garment geometry adaptation.
To isolate the effect of
adapting GarmentParticles, we run the released and adapted
checkpoints on the 40 I2G-Dynamics instances with our
predicted physics for both. The released checkpoint fails
to sew 11 of the 40 inputs, while the adapted model sews all
40. On the 29 instances both models sew, adaptation lowers
mean CD from 140.46 to 44.81.
Table 5. Physics estimation input ablation. We use ground-truth
I2G-Mechanics attributes and average NMAE and Spearman cor-
relation over all 18 physics parameters. #F denotes the number
of remaining input features. Material composition accounts for 33
features, one per fiber type.
Removed
#F NMAE ↓
∆
Spear. ↑
None (all)
35
0.042
—
0.60
Structure
34
0.048
+15%
0.60
Family
34
0.043
+2%
0.58
Composition
2
0.044
+4%
0.55
Fabric attributes for physics estimation.
We remove
one input group at a time from TabPFN and evaluate on the
571 I2G-Mechanics test fabrics (Tab. 5). Removing struc-
ture type increases NMAE the most, from 0.042 to 0.048
(+15%). Removing fabric family or material composition
increases NMAE by only 2% and 4%, respectively, but re-
duces Spearman correlation from 0.60 to 0.58 and 0.55. Us-
ing a one-hot encoding of the ground-truth dominant mate-
rial instead of the full fiber composition increases TabPFN’s
NMAE only slightly, from 0.042 to 0.043. This supports
our choice of predicting only the dominant material from a
single image.
Table 6. Physics parameter estimation baselines. We train all
methods on 669 samples and evaluate them on the same 571 I2G-
Mechanics test fabrics. Metrics are averaged over the 18 predicted
physics parameters. We use ground-truth fabric attributes, includ-
ing the full fiber composition, to evaluate physics parameter esti-
mation independently of fabric attribute prediction.
Method
NMAE ↓
Spearman ↑
TabPFN-2.5 [25]
0.042
0.601
Random Forest Regressor
0.047
0.574
MLP (5-layer)
0.056
0.561
SVR (exponential kernel)
0.070
0.522
Attribute-to-physics baselines.
We compare TabPFN
with Random Forest, Support Vector Regression, and a
five-layer MLP for physics parameter estimation (Tab. 6).
TabPFN achieves the lowest NMAE (0.042) and high-
est Spearman (0.601), followed by Random Forest (0.047
NMAE, 0.574 Spearman). These results suggest that mod-
els capable of capturing interactions among categorical at-
tributes are particularly effective for this task.
5. Conclusion
Image2Garment predicts sewing patterns and physical fab-
ric parameters from one image without per-garment in-
verse optimization. Fine-tuning GarmentParticles reduces
squared Chamfer distance by 41.9% on held-out edits. By
linking I2G-Attributes and I2G-Mechanics through fabric
attributes, we can estimate physical parameters without
paired image–physics training data.
Across all 40 pairs
in I2G-Dynamics, our full system achieves a mean CD
of 46.10, compared with 136.64 for ChatGarment.
Our
predicted physics parameters improve simulation accuracy
even when the ground-truth sewing patterns are held fixed.
Limitations and future work.
Our method is limited to
single-layer garments. Fabrics with different mechanical
properties can look nearly identical in a photograph, and
representing blends by their dominant fiber discards infor-
mation about secondary fibers. Our geometry evaluation
relies on edited renders that may differ from the source gar-
ments despite filtering. Our dynamic evaluation uses syn-
thetic garments and motions. Future work could address
layered clothing and evaluate predictions on real garments
with measured physical parameters and recorded motion.
Acknowledgements.
We would like to thank LVMH for
partial support of this work. We acknowledge support from
Kiyohiro Nakayama’s NSF Graduate Research Fellowship
and from JST ASPIRE under Grant No. JPMJAP2404. Fi-
nally, we thank Stanford’s Marlowe cluster for providing
GPU resources for training and evaluation.


---

References
[1] CLO-SET Connect.
https://connect.clo-set.
com. Accessed: November 2025. S6
[2] Textura. https://textura.ai. Accessed: November
2025. S6
[3] Thiemo Alldieck, Marcus Magnor, Weipeng Xu, Christian
Theobalt, and Gerard Pons-Moll. Video based reconstruc-
tion of 3d people models. In 2018 IEEE/CVF Conference on
Computer Vision and Pattern Recognition, 2018. 2
[4] Thiemo Alldieck, Marcus Magnor, Bharat Lal Bhatnagar,
Christian Theobalt, and Gerard Pons-Moll. Learning to re-
construct people in clothing from a single RGB camera. In
IEEE Conference on Computer Vision and Pattern Recogni-
tion (CVPR), 2019. 2
[5] Thiemo Alldieck, Gerard Pons-Moll, Christian Theobalt,
and Marcus Magnor. Tex2shape: Detailed full human body
geometry from a single image. In IEEE International Con-
ference on Computer Vision (ICCV). IEEE, 2019. 2
[6] Anton Bakhtin, Laurens van der Maaten Wu, Justin John-
son, Laura Gustafson, and Ross Girshick.
Phyre:
A
new benchmark for physical reasoning.
arXiv preprint
arXiv:1908.05656, 2019. 2
[7] Peter W Battaglia, Razvan Pascanu, Matthew Lai, Danilo
Rezende, and Koray Kavukcuoglu. Interaction networks for
learning about objects, relations and physics. In Advances in
Neural Information Processing Systems (NeurIPS), 2016. 2
[8] Hugo Bertiche, Meysam Madadi, and Sergio Escalera. Neu-
ral cloth simulation. ACM Transactions on Graphics (TOG),
41(6):1–14, 2022. 2
[9] K. S. Bhat, C. D. Twigg, J. K. Hodgins, P. K. Khosla, Z.
Popovi´c, and S. M. Seitz. Estimating cloth simulation param-
eters from video. In ACM SIGGRAPH/Eurographics Sympo-
sium on Computer Animation, 2003. 2, 3
[10] Bharat Lal Bhatnagar, Garvita Tiwari, Christian Theobalt,
and Gerard Pons-Moll. Multi-garment net: Learning to dress
3d people from images. In IEEE International Conference on
Computer Vision (ICCV). IEEE, 2019. 2
[11] Siyuan Bian, Chenghao Xu, Yuliang Xiu, Artur Grigorev,
Zhen Liu, Cewu Lu, Michael J Black, and Yao Feng. Chat-
garment: Garment estimation, generation and editing via
large language models. In IEEE Conference on Computer
Vision and Pattern Recognition, 2025. 1, 2, 5, S1
[12] Michael B Chang, Tomer Ullman, Antonio Torralba, and
Joshua B Tenenbaum.
A compositional object-based ap-
proach to learning physical dynamics.
arXiv preprint
arXiv:1612.00341, 2016. 2
[13] Patrick John Chia, Giuseppe Attanasio, Federico Bianchi,
Silvia Terragni, Ana Rita Magalh˜aes, Diogo Goncalves, Ciro
Greco, and Jacopo Tagliabue. Contrastive language and vi-
sion learning of general fashion concepts, 2023. 3, 6
[14] CLO Virtual Fashion. Marvelous designer, 2024. 3D gar-
ment design & cloth simulation software. S7
[15] Donald Clyde, Rasmus Tamstorf, and Joseph Teran. Model-
ing and data-driven parameter estimation for woven fabrics.
In Proceedings of the ACM SIGGRAPH/Eurographics Sym-
posium on Computer Animation (SCA), 2017. 3
[16] Enric Corona, Albert Pumarola, Guillem Aleny`a, Ger-
ard Pons-Moll, and Francesc Moreno-Noguer.
Smplicit:
Topology-aware generative model for clothed people.
In
CVPR, 2021. 2
[17] Henar Dominguez-Elvira, Alicia Nic´as, Gabriel Cirio, Ale-
jandro Rodr´ıguez, and Elena Garces.
Practical Methods
to Estimate Fabric Mechanics from Metadata.
Computer
Graphics Forum, 2024. 3, 4
[18] Sebastian Ehrhardt, Aron Monszpart, Niloy Mitra, and An-
drea Vedaldi.
Unsupervised intuitive physics from visual
observations.
In Asian Conference on Computer Vision
(ACCV), 2018. 2
[19] Textile Exchange. Preferred fiber & materials market report
2021. Textile Exchange: Lamesa, TX, USA, 4, 2021. 4
[20] Xudong Feng, Wenchao Huang, Weiwei Xu, and Huamin
Wang.
Learning-based bending stiffness parameter esti-
mation by a drape tester. ACM Transactions on Graphics
(TOG), 2022. 2
[21] Yao Feng, Jinlong Yang, Marc Pollefeys, Michael J. Black,
and Timo Bolkart.
Capturing and animation of body and
clothing from monocular video. In SIGGRAPH Asia 2022
Conference Papers, 2022. 2
[22] L Fernandez. Distribution of textile fibers production world-
wide in 2020, by type, 2021. 4
[23] Alejandro Casta˜neda Garcia,
Jan Warchocki,
Jan van
Gemert, Daan Brinks, and Nergis Tomen. Learning physics
from video: Unsupervised physical parameter estimation
for continuous dynamical systems.
In Proceedings of the
Computer Vision and Pattern Recognition Conference, pages
27924–27933, 2025. 2
[24] Deshan Gong, Ningtao Mao, and He Wang. Bayesian differ-
entiable physics for cloth digitalization. In Proceedings of
the IEEE/CVF Conference on Computer Vision and Pattern
Recognition, 2024. 3
[25] L´eo Grinsztajn, Klemens Fl¨oge, Oscar Key, Felix Birkel,
Philipp Jund, Brendan Roof, Benjamin J¨ager, Dominik Sa-
faric, Simone Alessi, Adrian Hayler, et al. Tabpfn-2.5: Ad-
vancing the state of the art in tabular foundation models.
arXiv preprint arXiv:2511.08667, 2025. 2, 3, 5, 8, S9
[26] Oliver Groth, Fabian Fuchs, Ingmar Posner, and Andrea
Vedaldi.
Shapestacks: Learning vision-based physical in-
tuition for generalised object stacking. In European Confer-
ence on Computer Vision (ECCV), 2018. 2
[27] Michelle Guo, Matt Jen-Yuan Chiang, Igor Santesteban,
Nikolaos Sarafianos, Hsiao-yu Chen, Oshri Halimi, Aljaˇz
Boˇziˇc, Shunsuke Saito, Jiajun Wu, C Karen Liu, et al. Pgc:
Physics-based gaussian cloth from a single pose. In Proceed-
ings of the Computer Vision and Pattern Recognition Confer-
ence, pages 21215–21225, 2025. 1, 2
[28] Kaiming He, Georgia Gkioxari, Piotr Doll´ar, and Ross Gir-
shick.
Mask R-CNN.
In Proceedings of the IEEE Inter-
national Conference on Computer Vision, pages 2961–2969,
2017. 5
[29] Kai He, Kaixin Yao, Qixuan Zhang, Jingyi Yu, Lingjie Liu,
and Lan Xu. Dresscode: Autoregressively sewing and gen-
erating garments from text guidance, 2024. 2


---

[30] Tong He, Yuanlu Xu, Shunsuke Saito, Stefano Soatto, and
Tony Tung. Arch++: Animation-ready clothed human re-
construction revisited. In Proceedings of the IEEE/CVF In-
ternational Conference on Computer Vision (ICCV), pages
11046–11056, 2021. 2
[31] Edward J Hu, Yelong Shen, Phillip Wallis, Zeyuan Allen-
Zhu, Yuanzhi Li, Shean Wang, Lu Wang, and Weizhu Chen.
Lora: Low-rank adaptation of large language models. ICLR,
2022. 5
[32] Zeng Huang, Yuanlu Xu, Christoph Lassner, Hao Li, and
Tony Tung. ARCH: Animatable Reconstruction of Clothed
Humans . In 2020 IEEE/CVF Conference on Computer Vi-
sion and Pattern Recognition (CVPR), Los Alamitos, CA,
USA, 2020. IEEE Computer Society. 2
[33] Moon-Hwan Jeong, Dong-Hoon Han, and Hyeong-Seok Ko.
Garment capture from a photograph. Comput. Animat. Vir-
tual Worlds, 26(3–4):291–300, 2015. 2
[34] Boyi Jiang, Juyong Zhang, Yang Hong, Jinhao Luo, Ligang
Liu, and Hujun Bao. Bcnet: Learning body and cloth shape
from a single image. In Computer Vision – ECCV 2020: 16th
European Conference, Glasgow, UK, August 23–28, 2020,
Proceedings, Part XX, page 18–35, Berlin, Heidelberg, 2020.
Springer-Verlag. 2
[35] Boyi Jiang, Yang Hong, Hujun Bao, and Juyong Zhang. Sel-
frecon: Self reconstruction your digital avatar from monocu-
lar video. In IEEE/CVF Conference on Computer Vision and
Pattern Recognition (CVPR), 2022. 2
[36] Eunjung Ju, Kwang-yun Kim, Sungjin Yoon, Eungjune
Shim, Gyoo-Chul Kang, Phil Sik Chang, and Myung Geol
Choi. Estimating cloth simulation parameters from tag infor-
mation and cusick drape test. In Computer Graphics Forum,
page e15027. Wiley Online Library, 2024. 1, 3
[37] Rama Krishna Kandukuri, Jan Achterhold, Michael Moeller,
and Joerg Stueckler.
Physical representation learning and
parameter identification from video using differentiable
physics. International Journal of Computer Vision, 130(1):
3–16, 2022. 2
[38] Alexander Kirillov, Eric Mintun, Nikhila Ravi, Hanzi Mao,
Chloe Rolland, Laura Gustafson, Tete Xiao, Spencer White-
head, Alexander C. Berg, Wan-Yen Lo, Piotr Doll´ar, and
Ross Girshick. Segment anything. In Proceedings of the
IEEE/CVF International Conference on Computer Vision,
pages 4015–4026, 2023. 5
[39] Maria Korosteleva and Sung-Hee Lee. Neuraltailor: Recon-
structing sewing pattern structures from 3d point clouds of
garments. ACM Trans. Graph., 41(4), 2022. 2
[40] Maria Korosteleva and Olga Sorkine-Hornung.
Garment-
Code:
Programming parametric sewing patterns.
ACM
Transaction on Graphics, 42(6), 2023. SIGGRAPH ASIA
2023 issue. 2, 5, S3
[41] Maria Korosteleva, Timur Levent Kesdogan, Fabian Kem-
per, Stephan Wenninger, Jasmin Koller, Yuhan Zhang, Mario
Botsch, and Olga Sorkine-Hornung. GarmentCodeData: A
dataset of 3D made-to-measure garments with sewing pat-
terns. In Computer Vision – ECCV 2024, 2024. 2, 4, S1
[42] Verica Lazova, Eldar Insafutdinov, and Gerard Pons-Moll.
360-Degree Textures of People in Clothing from a Single Im-
age . In 2019 International Conference on 3D Vision (3DV),
pages 643–653, Los Alamitos, CA, USA, 2019. IEEE Com-
puter Society. 2
[43] Long Le, Ryan Lucas, Chen Wang, Chuhao Chen, Dinesh Ja-
yaraman, Eric Eaton, and Lingjie Liu. Pixie: Fast and gener-
alizable supervised learning of 3d physics from pixels. arXiv
preprint arXiv:2508.17437, 2025. 2
[44] Changmin Lee, Jihyun Lee, and Tae-Kyun Kim.
Mpma-
vatar: Learning 3d gaussian avatars with accurate and robust
physics-based dynamics, 2025. 2
[45] Adam Lerer, Sam Gross, and Rob Fergus. Learning phys-
ical intuition of block towers by example. In Proceedings
of the 33rd International Conference on Machine Learning
(ICML), 2016. 2
[46] Ming Li, Hui Shan, Kai Zheng, Chentao Shen, Siyu Liu,
Yanwei Fu, Zhen Chen, and Xiangru Huang. Reweaver: To-
wards simulation-ready and topology-accurate garment re-
construction, 2026. 2
[47] Peizhuo Li, Tuanfen Wang, Timur Kesdogan, Duygu Ceylan,
and Olga Sorkine-Hornung. Neural garment dynamics via
manifold-aware transformers. In Eurographics, 2024. 2
[48] Ren Li, Corentin Dumery, Benoit Guillard, and Pascal Fua.
Garment Recovery with Shape and Deformation Priors. In
Proceedings of the IEEE/CVF Conference on Computer Vi-
sion and Pattern Recognition, 2024. 2
[49] Ren Li, Cong Cao, Corentin Dumery, Yingxuan You, Hao Li,
and Pascal Fua. Single view garment reconstruction using
diffusion mapping via pattern coordinates. In Proceedings
of the Special Interest Group on Computer Graphics and In-
teractive Techniques Conference Conference Papers, pages
1–11, 2025. 2
[50] Siran Li, Chen Liu, Ruiyang Liu, Zhendong Wang, Gaofeng
He, Yong-Lu Li, Xiaogang Jin, and Huamin Wang. Garma-
genet: A multimodal generative framework for sewing pat-
tern design and generic garment modeling. arXiv preprint
arXiv:2504.01483, 2025. 2
[51] Xuan Li, Chang Yu, Wenxin Du, Ying Jiang, Tianyi Xie,
Yunuo Chen, Yin Yang, and Chenfanfu Jiang. Dress-1-to-
3: Single image to simulation-ready 3d outfit with diffu-
sion prior and differentiable physics. ACM Transactions on
Graphics (TOG), 44(4):1–16, 2025. 2, 5
[52] Yifei Li, Hsiao-yu Chen, Egor Larionov, Nikolaos Sarafi-
anos, Wojciech Matusik, and Tuur Stuyck.
Diffavatar:
Simulation-ready garment optimization with differentiable
simulation. In Proceedings of the IEEE/CVF Conference on
Computer Vision and Pattern Recognition, 2024. 1, 2
[53] Lijuan Liu, Xiangyu Xu, Zhijie Lin, Jiabin Liang, and
Shuicheng Yan. Towards garment sewing pattern reconstruc-
tion from a single image. ACM Transactions on Graphics
(SIGGRAPH Asia), 2023. 1, 2
[54] Shilong Liu, Zhaoyang Zeng, Tianhe Ren, Feng Li, Hao
Zhang, Jie Yang, Qing Jiang, Chunyuan Li, Jianwei Yang,
Hang Su, Jun Zhu, and Lei Zhang. Grounding DINO: Mar-
rying DINO with grounded pre-training for open-set object
detection. arXiv preprint arXiv:2303.05499, 2023. 5
[55] Shengqi Liu, Yuhao Cheng, Zhuo Chen, Xingyu Ren, Wen-
han Zhu, Lincheng Li, Mengxiao Bi, Xiaokang Yang, and
Yichao Yan.
Multimodal latent diffusion model for com-


---

plex sewing pattern generation. International Conference on
Computer Vision (ICCV), 2025. 2
[56] Browzwear Solutions Pte Ltd.
Browzwear — digital ap-
parel design and development platform, 2025.
Accessed:
2025-11-12. S7
[57] Weijia Mao, Chengcheng Tang, Robert Tong, Zhaoqi Wang,
and Ming C Li. Video classification of cloth simulations us-
ing deep networks. In Pacific Graphics (PG), 2020. 2
[58] Gyeongsik Moon, Hyeongjin Nam, Takaaki Shiratori, and
Kyoung Mu Lee. 3d clothed human reconstruction in the
wild. In European Conference on Computer Vision (ECCV),
2022. 2
[59] Kiyohiro Nakayama, Jan Ackermann, Timur Levent Kes-
dogan, Yang Zheng, Maria Korosteleva, Olga Sorkine-
Hornung, Leonidas J Guibas, Guandao Yang, and Gordon
Wetzstein. Aipparel: A multimodal foundation model for
digital garments. In Proceedings of the Computer Vision and
Pattern Recognition Conference, 2025. 1, 2, 5, S1
[60] Kiyohiro Nakayama, I-Chao Shen, Ruofan Liu, Yiming
Wang, Gordon Wetzstein, and Takeo Igarashi. Garment par-
ticles: A 2d–3d symmetric garment representation for gen-
eration and editing. In Proceedings of the Special Interest
Group on Computer Graphics and Interactive Techniques
Conference Conference Papers, pages 1–12, 2026. 2
[61] Bo Peng, Yunfan Tao, Haoyu Zhan, Yudong Guo, and
Juyong Zhang.
Pica:
Physics-integrated clothed avatar.
IEEE Transactions on Visualization and Computer Graph-
ics, pages 1–15, 2025. 2
[62] Gerard Pons-Moll, Sergi Pujades, Sonny Hu, and Michael J.
Black. Clothcap: Seamless 4d clothing capture and retarget-
ing. In ACM Transactions on Graphics (SIGGRAPH), 2017.
2
[63] Qwen Team. Qwen3.5-9B. https://huggingface.
co/Qwen/Qwen3.5-9B, 2026. 5
[64] Abdullah
Haroon
Rasheed,
Victor
Romero,
Florence
Bertails-Descoubes,
Stefanie
Wuhrer,
Jean-S´ebastien
Franco, and Arnaud Lazarus.
Learning to measure the
static friction coefficient in cloth contact. In Proceedings of
the IEEE/CVF conference on computer vision and pattern
recognition, 2020. 3
[65] Li Ren, Benoit Guillard, Edoardo Remelli, and Pascal Fua.
DIG: Draping Implicit Garment over the Human Body. In
Asian Conference on Computer Vision, 2022. 2
[66] Carlos Rodriguez-Pardo, Melania Prieto-Mart´ın, Dan Casas,
and Elena Garces. How Will It Drape Like? Capturing Fabric
Mechanics from Depth Images. Computer Graphics Forum,
42(2), 2023. 3
[67] Boxiang Rong, Artur Grigorev, Wenbo Wang, Michael J.
Black, Bernhard Thomaszewski, Christina Tsalicoglou,
and Otmar Hilliges.
Gaussian Garments:
Reconstruct-
ing simulation-ready clothing with photorealistic appearance
from multi-view video. In International Conference on 3D
Vision 2025, 2025. 1, 2
[68] Shunsuke Saito, Zeng Huang, Ryota Natsume, Shigeo Mor-
ishima, Angjoo Kanazawa, and Hao Li. Pifu: Pixel-aligned
implicit function for high-resolution clothed human digitiza-
tion. In Proceedings of the IEEE/CVF international confer-
ence on computer vision, 2019. 2
[69] Igor Santesteban, Miguel A Otaduy, and Dan Casas. Snug:
Self-supervised neural dynamic garments. In Proceedings
of the IEEE/CVF conference on computer vision and pattern
recognition, 2022. 2
[70] Zeng Tao, Ying Jiang, Yunuo Chen, Tianyi Xie, Huamin
Wang, Yingnian Wu, Yin Yang, Abishek Sampath Kumar,
Kenji Tashiro, and Chenfanfu Jiang.
Dresswild:
Feed-
forward pose-agnostic garment sewing pattern generation
from in-the-wild images, 2026. 2
[71] Huamin Wang, James F O’Brien, and Ravi Ramamoorthi.
Data-driven elastic models for cloth: modeling and measure-
ment. ACM transactions on graphics (TOG), 2011. 1, 3
[72] Wenbo Wang, Hsuan-I Ho, Chen Guo, Boxiang Rong, Ar-
tur Grigorev, Jie Song, Juan Jose Zarate, and Otmar Hilliges.
4d-dress: A 4d dataset of real-world human clothing with se-
mantic annotations. In Proceedings of the IEEE Conference
on Computer Vision and Pattern Recognition (CVPR), 2024.
2
[73] Nicholas Watters, Daniel Zoran, Theophane Weber, Peter
Battaglia, Razvan Pascanu, and Andrea Tacchetti.
Visual
interaction networks: Learning a physics simulator from
video. In Advances in Neural Information Processing Sys-
tems (NeurIPS), 2017. 2
[74] Jiajun Wu, Ilker Yildirim, Joseph J Lim, William T Free-
man, and Joshua B Tenenbaum. Galileo: Perceiving physical
object properties by integrating a physics engine with deep
learning. In Advances in Neural Information Processing Sys-
tems (NeurIPS), 2015.
[75] Jiajun Wu, Erika Lu, Pushmeet Kohli, William T Freeman,
and Joshua B Tenenbaum. Learning to see physics via visual
de-animation. In Advances in Neural Information Processing
Systems (NeurIPS), 2017. 2
[76] Yuliang
Xiu,
Jinlong
Yang,
Dimitrios
Tzionas,
and
Michael J. Black. ICON: Implicit Clothed humans Obtained
from Normals. In Proceedings of the IEEE/CVF Conference
on Computer Vision and Pattern Recognition (CVPR), pages
13296–13306, 2022. 2
[77] Yuliang Xiu, Jinlong Yang, Xu Cao, Dimitrios Tzionas,
and Michael J. Black.
ECON: Explicit Clothed humans
Optimized via Normal integration.
In Proceedings of the
IEEE/CVF Conference on Computer Vision and Pattern
Recognition (CVPR), 2023. 2
[78] Shan Yang, Junbang Liang, and Ming C Lin. Learning-based
cloth material recovery from video. In Proceedings of the
IEEE International Conference on Computer Vision, pages
4383–4393, 2017. 2
[79] Shan Yang, Zherong Pan, Tanya Amert, Ke Wang, Licheng
Yu, Tamara Berg, and Ming C. Lin. Physics-inspired gar-
ment recovery from a single-view image.
ACM Trans.
Graph., 37(5), 2018. 2
[80] Kexin Yi, Chuang Gan, Yunzhu Li, Pushmeet Kohli, Jiajun
Wu, Antonio Torralba, and Joshua B Tenenbaum. Clevrer:
Collision events for video representation and reasoning.
In International Conference on Learning Representations
(ICLR), 2020. 2
[81] Boyang Yu, Frederic Cordier, and Hyewon Seo. Inverse gar-
ment and pattern modeling with a differentiable simulator. In
Computer Graphics Forum, 2024. 2


---

[82] Tianyuan Zhang, Hong-Xing Yu, Rundi Wu, Brandon Y
Feng, Changxi Zheng, Noah Snavely, Jiajun Wu, and
William T Freeman. Physdreamer: Physics-based interac-
tion with 3d objects via video generation. In European Con-
ference on Computer Vision. Springer, 2024. 2
[83] Yiqun Zhao, Chenming Wu, Binbin Huang, Yihao Zhi, Chen
Zhao, Jingdong Wang, and Shenghua Gao.
Surfel-based
gaussian inverse rendering for fast and relightable dynamic
human reconstruction from monocular videos. IEEE Trans-
actions on Pattern Analysis and Machine Intelligence, pages
1–17, 2025. 2
[84] Dongzhe Zheng, Siqiong Yao, Wenqiang Xu, and Cewu Lu.
Differentiable cloth parameter identification and state esti-
mation in manipulation. IEEE Robotics and Automation Let-
ters, 2024. 3
[85] Yang Zheng, Qingqing Zhao, Guandao Yang, Yifan Wang,
Donglai Xiang, Florian Dubost, Dmitry Lagun, Thabo
Beeler, Federico Tombari, Leonidas Guibas, and Gordon
Wetzstein. Physavatar: Learning the physics of dressed 3d
avatars from visual observations. In European Conference
on Computer Vision (ECCV), 2024. 1, 2, 3
[86] Feng Zhou, Ruiyang Liu, Chen Liu, Gaofeng He, Yong-Lu
Li, Xiaogang Jin, and Huamin Wang. Design2garmentcode:
Turning design concepts to tangible garments through pro-
gram synthesis. In Proceedings of the Computer Vision and
Pattern Recognition Conference, pages 23712–23722, 2025.
1, 2


---

S1. Overview
This supplementary material provides additional details on
our datasets, model design, and evaluation protocols, along
with further quantitative and qualitative results.
Videos
of dynamic draping simulations and qualitative compar-
isons are available on our project website at https:
//image2garment.github.io/.
Specifically, we
cover:
• Additional quantitative comparisons and qualitative ex-
amples
• Additional analysis of physics parameter estimation
• Implementation details of the physics parameter estimator
• Construction of I2G-Attributes, I2G-Mechanics, and the
I2G-Dynamics benchmark
• Detailed evaluation metrics and protocols for both fabric
attribute prediction and dynamic draping
S2. Additional Results
I2G-Dynamics benchmark.
We present additional qual-
itative results for the benchmark examples from the main
paper. For each example, we show the input frame, each
method’s simulated garment and the ground truth at several
unseen frames, and close-ups of characteristic wrinkle pat-
terns.
Figs. S1 to S3 provide additional qualitative comparisons
against baseline methods, complementing the quantitative
evaluation presented in the main paper. Across all exam-
ples, our method produces the most accurate garment re-
constructions, while baseline methods exhibit failure modes
such as collapsing geometry, incorrect garment shape, or
dynamics that diverge from the ground truth motion.
Using the ground-truth geometry, Figs. S4 to S6 iso-
late the effect of physics parameter estimation by compar-
ing simulations driven by our predicted physics parameters
against those driven by the physics of the most common
I2G-Mechanics material, showing that inaccurate physics
parameters lead to substantially different garment dynamics
from the ground truth. This confirms that faithful physics
parameter estimation is essential for producing realistic
cloth simulation.
In-the-Wild Videos.
Figs. S7 to S9 show qualitative re-
sults on in-the-wild videos, where ground-truth garment ge-
ometry and physics parameters are unavailable.
Stress Field Comparison.
Marvelous Designer exports
the internal stress field of a garment alongside its geome-
try over time, allowing us to evaluate how accurately differ-
ent physics parameters reproduce fabric stresses. We fix the
ground-truth garment geometry and vary only the physics
parameters. As shown in Fig. S10, our predicted param-
eters reproduce the ground-truth stress field more closely
than the most common material baseline where the differ-
ences are measurable, and perform comparably otherwise.
S3. Additional Dataset Details
S3.1. I2G-Dynamics Benchmark
We construct this benchmark to evaluate simulation-ready
garment generation under controlled motions with ground-
truth garment geometry and physics parameters.
Baseline and ablation suite.
This suite simulates gar-
ments against three motion sequences, each driven by the
mean SMPL body, the average of the male and female tem-
plates, with default shape parameters (β = 0), so that gar-
ment dynamics are not confounded by body-shape varia-
tion across sequences. The sequences are Jumping Jack
(175 frames at 24 fps), Joyful Jump (134 frames at 30 fps),
and Hit Reaction (121 frames at 30 fps); all three are an-
imated from publicly available Mixamo motions. In each
sequence the first frame is an A-pose and serves as the in-
put frame, after which the body transitions from the A-pose
to the true starting pose of the animation. We compute all
metrics on unseen frames after the transition, from frame
42 to 174 for Jumping Jack and from frame 42 to 120 for
Joyful Jump and Hit Reaction. Garment meshes are taken
from GarmentCodeData [41].
We simulate 40 garment samples across all three motion
sequences, representing 36 unique garments, four of which
have two geometry variants each. Each sample is assigned
one of 12 combinations of fabric attributes (dominant ma-
terial, structure type, and fabric family). The correspond-
ing materials range from lightweight silk organza (25 g/m2,
0.17 mm) to heavy acrylic rib knit (400 g/m2, 1.5 mm).
For the physics ablation, we fix ground-truth garment
geometry and compare our predicted physics with ground-
truth physics, the most common material baseline, and
ChatGarment’s rule-based physics. For the end-to-end com-
parison, we evaluate both geometry and physics against
ChatGarment [11] (with rule-based and most-common-
material physics) and AIpparel [59]. Together, these yield
918 simulations. AIpparel produces drapeable sewing pat-
terns for 26 of the 40 samples and is evaluated on those.
Fabric-Conditioned Test Image Generation.
Evaluat-
ing single-image garment reconstruction requires an image
of each garment, but I2G-Dynamics garments are avail-
able only as draped 3D meshes. To address this, we gen-
erate photorealistic test images while preserving ground-
truth garment geometry and physics parameters.
The
pipeline is illustrated in Fig. S11. We first assign each gar-
ment a ground-truth material from I2G-Mechanics. This


---

Input Frame
Unseen Test Frames
GT
Image2Garment (ours)
ChatGarment*
AIpparel*
Figure S1. Qualitative comparison on the Jumping Jack sequence. The leftmost column shows the single input frame given to every
method; the remaining columns show the simulated and rendered garment at successive points in the animation, with zoomed insets on
regions where the methods diverge. All methods are simulated under identical numerical settings, so differences reflect the reconstructed
geometry and predicted physics rather than the simulator. ChatGarment* reconstructs the garment too tightly. AIpparel* recovers a looser
neckline than the ground truth and, because its physics parameters are also wrong, its garment moves unrealistically over the sequence.
Image2Garment matches the ground truth most closely in both respects.
dataset provides physical measurements without fabric pho-
tographs. We therefore select a reference photograph from
the held-out I2G-Attributes split showing a worn garment
whose fabric most closely matches the assigned material.
All reference photographs match the assigned material’s
structure type and fabric family, and 29 of the 40 also match
its dominant material.
We then pair the nearest matching reference photograph
with the synthetic front-view render of the GCDv2 gar-
ment and use GPT Image 2 to generate a photorealistic
full-body catalog image. The prompt, reproduced verbatim
in Fig. S12, instructs the model to modify only the fabric
appearance based on the reference photograph while pre-
serving the ground-truth garment geometry. We generate


---

Input Frame
Unseen Test Frames
GT
Image2Garment (ours)
ChatGarment*
AIpparel*
Figure S2. Qualitative comparison on the Joyful Jump sequence. The leftmost column shows the single input frame given to every
method; the remaining columns show the simulated and rendered garment at successive points in the animation, with zoomed insets on
regions where the methods diverge. ChatGarment* reconstructs the garment too short, and AIpparel* recovers a neckline that is too loose.
Both are additionally assigned an incorrect material, so their simulated motion is unrealistic. Image2Garment follows the ground-truth
sequence most closely.
five images per garment and use an LLM to select the one
that best preserves the original geometry.
Simulation settings.
Rest-pose draping of every sewing
pattern uses the GarmentCode simulator [40]. All dynamic
simulations use Marvelous Designer 2025.1.157 with the
“Fitting (Accurate Fabric)” preset on GPU: time step 1/30 s
with 5 sub-steps, CG solver (residual 10−5, at most 50 it-
erations), nonlinear simulation, one self-collision iteration,
air damping 1.0 and gravity −9.8 m/s2. Collision uses the
default additional collision thickness of 2.5 mm on top of
each fabric’s own thickness, with avatar and self-collision
enabled. Friction (0.03) and internal damping (10−4) are
fixed for all methods.


---

Input Frame
Unseen Test Frames
GT
Image2Garment (ours)
ChatGarment*
AIpparel*
Figure S3. Qualitative comparison on the Hit Reaction sequence. The leftmost column shows the single input frame given to every
method; the remaining columns show the simulated and rendered garment at successive points in the animation, with zoomed insets on
regions where the methods diverge. AIpparel* simulates the garment lighter than it should be, so it lifts and settles too readily under the
motion. ChatGarment* reconstructs the garment geometry incorrectly, fitting it too tightly to the body. Image2Garment matches the ground
truth most closely.
S3.2. I2G-Attributes Dataset
Data Collection.
I2G-Attributes is assembled from re-
tail garment listings collected from five independent pub-
lic sources. Each listing pairs a product image of a model
wearing the garment with the vendor’s own product text,
from which we derive three labels: material composition,
fabric structure type, and fabric family. After normaliza-
tion, curation, and balancing, the final benchmark contains
2,355 garment images. The distribution of fabric attributes
is shown in Fig. S13.
Fabric Attribute Labels.
Each listing carries a vendor-
provided material composition
C = {(mj, pj)}N
j=1,


---

Input Frame
Unseen Test Frames
GT
Our Physics
Parameters
Most-Common Material
Parameters
Figure S4. Physics parameter ablation on the Jumping Jack sequence. Garment geometry is fixed to the ground-truth mesh and only the
physics parameters vary. We compare simulations driven by the ground-truth physics, by our predicted physics, and by the most-common-
material baseline. The baseline material is stiffer and heavier than ours, so our prediction produces more realistic motion.
with fiber names mj and percentages pj summing to 100.
We predict this composition’s dominant material (the fiber
with the largest share), together with the structure type and
fabric family, over a fixed vocabulary of 11 fiber names,
three structure types (woven, knit, others), and 40 fabric
families.
Woven fabrics correspond to interlaced yarns
(e.g., denim, poplin, twill), knit fabrics to interlooped yarns
(e.g., jersey, rib, fleece), and others to constructions that are
neither, such as mesh, lace, sequin and hide substitutes. We
group synonymous fabric descriptors into 57 fabric fami-
lies, some of which are later merged into broader categories
for prediction.
Label Normalization.
Since vendors use inconsistent
and overlapping terminology, we prioritize the fabric de-
scription over the product name when assigning fabric la-
bels. We standardize synonymous fiber names (e.g., Span-
dex and Lycra Elastane to Elastane, and Polyamide to Ny-
lon). We exclude references to garment trims (e.g., a dobby
dress with lace detailing is labeled as dobby rather than
lace). We use surface descriptors such as selvedge or shim-
mer only when no explicit fabric name is identified. We
discard samples with ambiguous or incomplete labels.
Dataset Curation and Splits.
Since fabric labels are de-
rived from product descriptions, we evaluate how consis-
tently products with the same fabric descriptor are assigned
the same fabric family. We define descriptor purity as the
percentage of products assigned the most common fabric
family for their descriptor. Among the evaluated products,
normalization increases descriptor purity from 87.40% to
96.21%. For the 11.0% of products mentioning multiple
fabrics, we prioritize the fabric description over the product
name. This reduces conflicting labels for similar fabrics and
provides more consistent supervision for fabric attribute es-
timation. We discard images that do not clearly show the
garment and subsample the remaining images to better rep-
resent less common combinations of fabric attributes. We


---

Input Frame
Unseen Test Frames
GT
Our Physics
Parameters
Most-Common Material
Parameters
Figure S5. Physics parameter ablation on the Joyful Jump sequence. Garment geometry is fixed to the ground-truth mesh and only the
physics parameters vary. Our prediction gets the softness and stretch right, while the baseline material is too stretchy and too light, so its
dress flares outwards further and stays flared for longer than the ground truth.
partition the dataset as described in Sec. 3.4, ensuring that
no garment appears in more than one split.
S3.2.1. Target-Aware Fabric Cropping
To isolate the fabric of the target garment, we filter prod-
uct images by garment category and metadata, then use a
COCO-pretrained Keypoint R-CNN to detect the primary
person and body keypoints. Grounding DINO localizes the
target garment within the person’s bounding box using the
garment category as a text prompt. For most garments, we
extract a rectangular fabric crop and assess its resolution
and sharpness. For open outerwear, we use SAM to seg-
ment the outer garment by placing positive points on the
sleeves or front panels and a negative point in the central
opening. We then select the sharpest sleeve or front-panel
crop between the shoulders and hips that meets the mask-
purity threshold, avoiding the inner shirt and similarly col-
ored trousers.
We set minimum thresholds of 0.55 for person detection
confidence, 8% for the image area occupied by the person,
0.65 for full-body visibility, 0.58 for standing pose confi-
dence, and 0.18 for the garment text and box scores. Fabric
crops must have a minimum short edge of 128 pixels and
a blur variance of at least 18. For open outerwear, at least
62% of the crop must belong to the segmented garment. We
discard images with incomplete bodies or failed person or
garment detection and manually review images with uncer-
tain poses, multiple people, blurred crops, or insufficient
outerwear coverage.
S3.3. I2G-Mechanics Dataset
I2G-Mechanics pairs fabric attributes with CLO3D physics
parameters for 1,361 distinct fabrics from two digital fab-
ric libraries, CLO-SET Connect [1] and Textura [2]. The
released dataset contains 669 training, 121 validation, and
571 test fabrics.
Each entry corresponds to a single digitized fabric with
fabric attributes and CLO3D physics parameters. The fabric


---

Input Frame
Unseen Test Frames
GT
Our Physics
Parameters
Most-Common Material
Parameters
Figure S6. Physics parameter ablation on the Hit Reaction sequence. Garment geometry is fixed to the ground-truth mesh and only the
physics parameters vary. The baseline material produces inaccurate folds and wrinkles, whereas ours follows those of the ground truth.
attributes include:
• Material composition including exact fiber percentages,
C ∈{Acrylic, Alpaca, Angora, Cashmere, Cotton, Cupro,
Hemp, Jute, Linen, Lyocell, Metallic, Modal, Nylon, Or-
ganic Cotton, PE (Polyethylene), PP (Polypropylene), PU
(Polyurethane), PVC (Polyvinyl chloride), Polyester, Rac-
coon, Recycled Nylon, Recycled Polyester, Silk, Spandex,
Supima Cotton, TENCEL™, TPE (Thermoplastic Elas-
tomer), TPU (Thermoplastic Poly Urethane), Triacetate,
Viscose Rayon, Viscose from Bamboo, Wool, vinyl acetate
copolymer};
• Fabric family (53 families in TabPFN’s training context),
f ∈{Canvas, Chambray / Oxford, Chiffon, Circular Knit
Spacer, Corduroy, Crepe, Crepe / CDC, Damask, Denim,
Dobby, Dobby / Jacquard, Double Knit / Interlock, Dou-
ble Weave, Duchess Satin, Flannel, Fleece, Gauze / Dou-
ble Gauze, Georgette, Interlining, Interlock, Jacquard
/ Brocade, Jacquard Knit, Jersey, Jersey / Single Jer-
sey, Lace, Loop Terry, Mesh / Tulle, Organza, Oxford,
Pique, Plaid, Plain, Plain Weave, Pointelle, Poplin, PVC,
Rib, Ripstop, Satin, Seersucker, Sequin, Stretch Lining,
Taffeta, Taffeta Lining, Tricot, Tulle, Tweed, Twill, Vegan
Fur, Vegan Leather, Vegan Suede, Voile, Waffle};
• Structure type s ∈{Knit, Woven, Lining, Others};
The corresponding CLO3D physics parameters de-
scribe the mechanical response of the fabric under
deformation
and
include
the
following:
P
∈
{ρ,
t, buckling stiffness {bbias-left, bbias-right, bwarp, bweft}, buck-
ling ratio {rbias-left, rbias-right, rwarp, rweft}, bending stiffness
{Bbias-left, Bbias-right, Bwarp, Bweft} (g·mm2/s2), shear stiff-
ness {Sleft, Sright} (g/s2), and stretch stiffness {Ewarp, Eweft}
(g/s2)}.
Each parameter describes a distinct aspect of the fab-
ric’s mechanical behavior, governing resistance to compres-
sion, bending, in-plane shear, and tension, and is expressed
in the parameterization of CLO3D, which Marvelous De-
signer [14] shares; other simulators such as Browzwear [56]
would require a conversion. Each fabric sample is measured
using the CLO Fabric Kit; we use these measurements with-
out additional scale factors, enabling a supervised mapping


---

GT
Image2Garment (ours)
ChatGarment*
AIpparel*
Figure S7. Qualitative comparison on an in-the-wild jumping video. The top row shows the source video, from which only the first
frame is used as input; the rows below show each method’s garment after simulation.
from interpretable fabric attributes to measurable mechani-
cal response.
Preprocessing.
We remove duplicate fabrics from each
source using their unique fabric identifiers. We represent
material composition as percentages over the 33 fiber types
described above and normalize them to sum to 100%. We
then merge the two datasets and remove duplicate entries.
We standardize the labels for fabric families and the four
structure types across both sources.
Of the measured quantities, we predict the 18 physics
parameters listed above. Friction and internal damping are
measured but excluded from the prediction target because
they are roughly constant for all materials in our dataset.
Fig. S14 visualizes the distributions of fabric families, struc-
ture types, material compositions, and physics parameters.
The 18 physics parameters in the dataset exhibit wide dy-
namic ranges. Areal density spans 21–830 g/m2 (mean 187,
CV = 49%), while thickness ranges from 0.01 to 40 mm
(mean 0.64 mm, CV = 206%), reflecting the contrast be-
tween ultra-thin linings and heavier woven fabrics. Bending
stiffness spans roughly six orders of magnitude, from 3 to
3.1 × 106 g·mm2/s2, with CV values of 651–936% and pro-
nounced right-skewness (skewness ≈21–25). Shear stiff-
ness ranges from 329 to 3 × 106 g/s2 (CV ≈163%, skew-
ness ≈3.1), while warp stretch stiffness is comparatively
more symmetric (skewness = 0.40), ranging from 5,579 to
3 × 106 g/s2 with a median near 431,000 g/s2. Buckling


---

GT
Image2Garment (ours)
ChatGarment*
AIpparel*
Figure S8. Qualitative comparison on an in-the-wild movie clip. The top row shows the source video, from which only the first frame
is used as input; the rows below show each method’s garment after simulation.
stiffness and buckling ratio are bounded within [0, 0.99] and
[0, 0.9], respectively, with medians near 0.25 and 0.30 and
CV values of approximately 86–91%.
S4. Implementation Details
S4.1. Fabric Attribute Estimator
We fine-tune Qwen3.5-9B with BF16 LoRA adapters in the
visual and language paths. The adapter rank is 32, alpha
is 64, and dropout is 0.05. We train for four epochs with
global batch size 24, learning rate 10−5, cosine decay, and
3% warmup, selecting step 300 by minimum teacher-forced
validation loss. The model receives one RGB crop and a
fixed instruction, and emits a JSON object with the dom-
inant material, structure type, and fabric family. At infer-
ence, thinking mode is disabled and decoding is greedy with
one beam; the output is parsed against the closed vocabulary
and passed to the physics stage. Accuracy of the selected
checkpoint is reported in Tab. 1 of the main paper.
S4.2. Physics Parameter Estimator
We use TabPFN-2.5 [25] to map fabric attributes to physics
parameters. Each fabric is represented by 35 features, in-
cluding the percentages of 33 fiber types, structure type,
and fabric family. While I2G-Mechanics provides the full
material composition of each fabric, at inference we use
a one-hot encoding of the dominant material predicted by
Qwen3.5-9B, together with the predicted structure type and


---

GT
Image2Garment (ours)
ChatGarment*
Figure S9. Qualitative comparison on an in-the-wild spinning dance video. The top row shows the source video, from which only the
first frame is used as input; the rows below show each method’s garment after simulation. AIpparel* is omitted here, as it does not produce
a drapeable sewing pattern for this garment.
fabric family. We fit a separate regressor for each of the 18
physics parameters. TabPFN handles normalization inter-
nally and returns predictions in their original physical units.
Rule-based baseline.
Adapting ChatGarment, we prompt
GPT-6 (gpt-6-sol) with a garment image and a list of 30
material classes, each defined by a fabric structure, family,
and dominant fiber with at least five I2G-Mechanics train-
ing fabrics. The selected class thus provides the estimated
fabric attributes, and the 18 measured parameters of its rep-
resentative fabric are used as the prediction, without Chat-
Garment’s rating-based scaling. The representative is the
fabric closest to the class median in standardized log-space
over stiffness, thickness, and weight. We query the model
once per garment and report this single run.
S4.3. Garment Geometry Adaptation
We initialize our model from the released GCDv2 image-
conditioned GarmentParticles checkpoint and adapt its
particle-generative first stage to the curated realistic im-
ages. The DINOv2 image encoder remains frozen, while
we jointly fine-tune the diffusion backbone and image-
conditioning projection, updating all backbone weights. We
disable text conditioning, use only front views, and apply
image-conditioning dropout with probability 0.1 to preserve
support for classifier-free guidance. Training follows the
original flow-matching objective on variable-length sets of
up to 8,192 particles.
We optimize in bfloat16 with a learning rate of 5 ×
10−7 for the pretrained backbone and 5 × 10−6 for the
image-conditioning modules, a 100-step warm-up, gradi-
ent clipping at 1.0, and no weight decay.
We fine-tune
for 400 optimization steps using distributed sharding across
seven GPUs. The released second-stage particle-to-sewing-
pattern edge model remains unchanged and maps the pre-
dicted particles to panel boundaries, transformations, and
stitches.
S5. Ablations
S5.1. Physics Estimation Input Ablation
We discuss the results of the TabPFN input ablation
in Tab. 5 of the main paper.
Removing structure type causes the largest degrada-


---

Table S1. Fabric Family Mapping from I2G-Attributes to I2G-Mechanics. The 40 fabric families predicted by Qwen3.5-9B are
mapped to 27 I2G-Mechanics families represented in TabPFN’s training data. n denotes the number of I2G-Mechanics samples in each
target family. Families with fewer than three samples or absent from TabPFN’s training data are mapped to a broader fabric category.
Structure types (woven, knit, and others) map directly between datasets. Since I2G-Attributes labels only the outer garment fabric, we
exclude the Lining category.
I2G-Attributes
I2G-Mechanics
n
I2G-Attributes
I2G-Mechanics
n
bengaline
Plain
159
mesh
Mesh / Tulle
18
broderie
Plain
159
metallic
Plain
159
canvas
Canvas
242
organza
Plain
159
chambray
Chambray / Oxford
12
oxford
Chambray / Oxford
12
cheesecloth
Plain
159
pique
Pique
5
chiffon
Chiffon
9
plain
Plain
159
corduroy
Corduroy
13
plisse
Dobby
30
crepe
Crepe / CDC
6
pointelle
Jersey
277
crochet
Mesh / Tulle
18
poplin
Poplin
32
denim
Denim
12
rib
Rib
17
dobby jacquard
Dobby / Jacquard
16
satin
Satin
37
double knit interlock
Interlock
3
scuba
Double Knit / Interlock
20
flannel
Flannel
6
seersucker
Seersucker
10
fleece
Fleece
12
sequin
Plain
159
french terry
Loop Terry
3
slinky
Jersey
277
gingham
Plaid
25
tricot
Tricot
39
herringbone
Twill
130
tulle
Tulle
3
jersey
Jersey
277
twill
Twill
130
lace
Lace
14
velvet
Dobby
30
leather
Vegan Leather
11
waffle
Rib
17
tion in accuracy, increasing NMAE from 0.042 to 0.048
(+15%). This is consistent with the physical intuition that
whether a fabric is woven or knitted strongly influences its
bending, shear, and stretch response, and it makes structure
the single most valuable categorical input despite being only
one column.
Removing fabric family slightly increases NMAE to
0.043 (+2%) but reduces Spearman from 0.60 to 0.58. This
suggests that fabric family is largely redundant with struc-
ture and composition for predicting absolute parameter val-
ues, but still helps rank fabrics for each parameter, likely
by distinguishing fabrics with similar compositions and the
same structure type.
Removing the material composition increases NMAE to
0.044 (+4%) and reduces Spearman to 0.55. This is a strik-
ing result: discarding all 33 composition columns and leav-
ing only the two categorical labels costs less than discarding
structure alone. This suggests that the two labels capture
much of the information needed to predict fabric mechan-
ics, consistent with fabric behavior depending more on con-
struction than on fiber content. We note that this holds at
the scale of our training context and does not imply compo-
sition is dispensable in general.
Rank correlation behaves differently from absolute er-
ror. Removing structure type leaves Spearman unchanged
at 0.60, whereas removing fabric family or material compo-
sition costs two and five points, respectively. Thus, struc-
ture type drives the magnitude of the predicted parameters
but not their ordering, while family and composition do the
opposite. Considering NMAE alone would underestimate
the contribution of fabric family to the relative ordering of
fabrics.
Limitations.
Composition, structure and fabric family
cannot fully explain the variance of the physics parameters.
For example, thickness and areal density govern bending
and drape most directly, and bending rigidity scales with
the cube of thickness. However, neither is available as an in-
put, so the model must predict both alongside the stiffness
parameters. Other factors such as fabric sett, yarn twist,
and finishing treatment are also not available. Video-based
methods have the potential to recover what a single pho-
tograph cannot. The motion of a garment provides addi-
tional information about bending rigidity and areal density
through changes in folds, crease curvature, and hem motion.
S6. Fabric Attribute Estimation Metrics
For the final target-cropped Qwen3.5-9B model, we evalu-
ate:
• single-label accuracy and macro-F1 for dominant mate-
rial, structure type, and fabric family;
• joint exact-match accuracy, requiring all three labels to
match.
All final-model values are measured on the 236-image
I2G-Attributes held-out split, which is disjoint from the data
used for training and checkpoint selection.


---

m06
3.8 vs 30.7
MC
Ours
Ground truth
m18
15.3 vs 14.5
0
25
50
75
100
stress (kPa)
0
5
10
15
20
25
30
mean |Δ stress| vs true fabric (kPa)
m18
m08
m14
m02
m10
m15
m07
m16
m09
m20
m13
m06
noise floor
(b)  Per-material error
MC
Ours
(a) Stress map at frame 80 (same garment)
Figure S10. Stress field comparison. (a) Stress fields at frame
80 for the most common material baseline, our method, and the
ground truth, with garment geometry held fixed. Numbers indi-
cate the mean absolute stress error relative to the ground truth. (b)
Mean absolute per-face stress error for each of the 12 materials.
The shaded region indicates the variation between repeated simu-
lations with identical inputs.
S6.1. Structure Type Prediction Metrics
We evaluate structure type classification using overall accu-
racy and macro-averaged F1 score.
Overall Accuracy.
Accuracy = 1
N
N
∑︂
i=1
1
(︂
sgt
i = spred
i
)︂
(S1)
Macro-Averaged F1 Score.
F1macro = 1
|S|
∑︂
s∈S
F1s
(S2)
where
F1s = 2 Precisions Recalls
Precisions + Recalls
(S3)
(a) material
(b) geometry
(c) generated
Figure S11. Fabric-Conditioned Test Image Generation. We
condition GPT Image 2 on a reference photograph of a worn gar-
ment from I2G-Attributes (a) and the synthetic front-view render
of a GCDv2 garment (b) to generate a photorealistic test image (c)
that preserves garment geometry while adopting the fabric appear-
ance of the reference photograph. We show examples for woven
chiffon (top) and woven plaid wool (bottom).
with
Precisions =
TPs
TPs + FPs
,
Recalls =
TPs
TPs + FNs
.
Here, sgt
i
and spred
i
denote the ground-truth and predicted
structure types for example i, 1(·) is the indicator function,
S = {knit, woven, others} is the set of structure type classes,
and TPs, FPs, and FNs denote the true positives, false pos-
itives, and false negatives for class s, respectively.
S6.2. Dominant Material and Fabric Family Pre-
diction Metrics
We use the same definitions of overall accuracy and macro-
averaged F1 score as in structure type prediction, with the
label space S replaced by the dominant-material vocabulary
M (11 fibers) or the fabric family label space F (40 fami-
lies).
S7. Physics Parameter Estimation Metrics
We use the I2G-Mechanics dataset to estimate physics pa-
rameter values from ground-truth fabric family, structure
type, and full material composition. We report Spearman
correlation coefficient and normalized mean absolute error.
Spearman Correlation Coefficient.
ρ = corr
(︁
rank(ygt), rank(ypred)
)︁
,
(S4)
the Pearson correlation of the ranks. Tied values, which
are common because fabrics with identical attributes receive
identical predictions, are assigned their average rank.


---

TASK
Edit IMAGE 1 into a photorealistic ecommerce fashion photograph.
CHANGE ONLY
Replace the synthetic SMPL surface appearance with a realistic adult female model. Replace the visible garment fabric appearance with the material
from IMAGE 2: colour, texture, fibre character, surface grain, sheen, opacity, softness, thickness, and material response.
KEEP EXACTLY FROM IMAGE 1
• Canvas dimensions, camera, framing, lighting direction, and overall composition.
• Subject position, scale, full-body bounding box, and body proportions.
• Pose, orientation, and every limb, hand, and foot position.
• Garment silhouette, construction, panels, seams, edges, openings, closures, hems, fit, length, volume, drape, folds, and wrinkles.
Treat IMAGE 1 as a fixed coordinate and geometry template. Keep the top of the head, shoulders, elbows, wrists, waist, garment hem, and feet at
the same relative canvas positions. Do not correct or normalize the body, make the person taller or shorter, shift or rescale the subject, crop, zoom, or
redesign anything.
BACKGROUND
Use a clean, uniform white ecommerce-studio background across the entire canvas. The background must be white, opaque, neutral, and free of scenery,
texture, gradients, vignettes, horizons, props, or coloured areas. Do not produce a black, grey, coloured, transparent, or checkerboard background. Keep
only a restrained natural contact shadow beneath the feet.
IMAGE 2 is a material reference only. Do not copy its person, garment shape or construction, pose, crop, accessories, lighting, or background. Integrate
its material naturally over IMAGE 1’s garment geometry, with physically plausible variation across folds, curvature, tension, light, and shadow.
Do not add or remove garment parts, seams, trims, patterns, accessories, or design elements.
RESULT
A coherent real fashion-catalog photograph with realistic skin, face, hair, hands, feet, fabric, and contact shadows. Priority: exact spatial and structural
alignment with IMAGE 1, then a uniform white studio background, then realistic human appearance, then IMAGE 2 material appearance, then overall
photorealism.
Figure S12. Prompt for Fabric-Conditioned Test Image Generation. IMAGE 1 is the synthetic front-view render of the GCDv2 garment
on the mean SMPL body, and IMAGE 2 is the reference photograph of a worn garment from I2G-Attributes. The prompt prioritizes
preserving garment geometry over photorealism. We use the same prompt for all garments.
d) Multi-Material Composition
Jacquard(2.9%)
Metallic(3.0%)
Crochet(3.1%)
Bengaline(3.4%)
Tricot(7.0%)
Lace(5.4%)
Satin(5.3%)
Others 
Others
Cotton+Polyester
+Spandex(2.5%)
Linen+Rayon(2.6%)
Nylon+Polyester+Rayon(2.6%) Modal+Polyester(2.9%)
Polyester+Rayon(3.4%)
Nylon+Rayon(5.5%)
Polyester+Spandex(12.4%)
Nylon+Spandex(9.9%)
Cotton+Polyester (3.9%)
Cotton+Spandex(4.1%)
Spandex+Rayon(5.7%)
Nylon+Spandex+Rayon(6.6%)
Polyester
 Woven
(43.1%)
 Others(21.0%)
b) Fabric Family 
c) Structure Type
 Rayon (21.8%)
Silk(0.7%)
Linen(1.7%)
Modal(2.6%)
Lyocell(3.1%)
Wool(4.3%)
Acrylic(4.8%)
Leather(6.2%)
Nylon(8.3%)
a)Material Composition
Cotton 
Plain(8.4%)
Rib(8.3%)
Jersey(8.2%)
Knit
(35.9%)
Chiffon(2.8%)
Leather(7.5%)
(34.9%)
(38.0%)
(23.3%)
(23.1%)
Figure S13. I2G-Attributes Dataset. Distributions of fabric attributes across 2,355 garment images. Each image has three labels derived
from product descriptions: (a) dominant material, the fiber with the highest percentage, (b) fabric family, which characterizes the fabric’s
microstructure, drape, and surface appearance, and (c) structure type, which indicates how the yarns are interlaced or knitted. We limit the
number of samples for the three most common fibers, but polyester, cotton, and viscose rayon still account for 68% of samples. Of the 40
fabric families, we show the 12 most common and group the rest under Others. Just over half the garments (54.8%) contain two or more
fibers. Panel (d) shows the distribution of the 109 distinct fiber combinations in these garments.
Normalized Mean Absolute Error (NMAE). For both
I2G-Mechanics and I2G-Dynamics, we normalize the ab-
solute error for each physics parameter by its range on the
I2G-Mechanics test set and average over P = 18 physics
parameters and N samples.
NMAE =
1
NP
N
∑︂
i=1
P
∑︂
j=1⃓⃓⃓
ypred
ij
−ygt
ij⃓⃓⃓
ygt
j,max −ygt
j,min
.
(S5)
Here, ypred
ij
and ygt
ij denote the predicted and ground-truth
values of parameter j for sample i.
S8. Dynamic Draping Metrics
To evaluate dynamic draping, we compare our simulated
garment meshes against ground-truth cloth meshes on every
evaluated frame (Sec. S3.1). We use two metrics:
• Chamfer Distance (CD) ↓: We sample points from the
surface of both the predicted and ground-truth simulated
meshes at each frame and compute the symmetric squared
Chamfer distance in m2. The reported CD is averaged
over frames and scaled by 104 for readability.
• Intersection-over-Union (IoU) ↑: We voxelize the sur-


---

a) Material Composition
Polyester (38.8%)
Cotton (25.3%)
Nylon (8.9%)
Recycled Polyester (3.8%)
Viscose Rayon (3.5%)
Organic Cotton (3.4%)
Wool (2.1%)
Spandex (1.9%)
Linen (1.7%)
Others (10.7%)
b) Fabric Family
Plain (11.7%)
Canvas (17.8%)
Jersey (20.4%)
Twill (9.6%)
Tricot (2.9%)
Satin (2.7%)
Poplin (2.4%)
Dobby (2.2%)
Plaid (1.8%)
Others (28.7%)
c) Structure Type
Woven (60.9%)
Knit (33.8%)
Others (2.7%)
Lining (2.6%)
d) Bending Bias Left Stiffness
(g·mm²/s²)
0
363
9
1.61e+04
e) Bending Bias Right Stiffness
(g·mm²/s²)
0
361
9
1.61e+04
f) Bending Warp Stiffness
(g·mm²/s²)
0
360
15
2.77e+04
g) Bending Weft Stiffness
(g·mm²/s²)
0
398
3
1.75e+04
h) Shear Left Stiffness
(g/s²)
0
538
329
5.34e+05
i) Shear Right Stiffness
(g/s²)
0
538
329
5.34e+05
j) Stretch Warp Stiffness
(g/s²)
0
395
5.58e+03
1.2e+06
k) Stretch Weft Stiffness
(g/s²)
0
386
500
1.2e+06
l) Weight
(gsm)
0
164
21
395
m) Thickness
(mm)
0
215
0.01
1.32
n) Buckling Ratio Bias Right
[0–1]
0
817
0
0.3
o) Buckling Bias Right Stiffness
0
819
0
0.45
Figure S14. I2G-Mechanics Dataset. I2G-Mechanics pairs fabric attributes with measured CLO3D physics parameters for 1,361 fab-
rics. The input attributes include material composition, fabric family, and structure type, which together capture fiber makeup, sur-
face/microstructural characteristics, and fabric construction. The target physics parameters describe cloth behavior in simulation, in-
cluding bending, shear, and stretch stiffness, weight, thickness, buckling ratio, and buckling stiffness. Subfigures show distributions for
(a) main fiber compositions, (b) fabric families, (c) structure types, (d)–(g) bending stiffness, (h)–(i) shear stiffness, (j)–(k) stretch stiffness,
(l) weight, (m) thickness, (n) buckling ratio bias right, and (o) buckling stiffness bias right. Buckling ratio and buckling stiffness in the
other directions are omitted since they follow similar distributions. Outliers beyond 1.5×IQR are excluded for visual clarity.
face of each mesh (no interior fill) with 1 cm voxels on
a shared grid, compute the intersection-over-union of the
occupied voxels, and average over frames.
S9. Typical Failure Modes
We observe several characteristic failure cases:
• Highly layered garments: I2G-Attributes labels only the
outer garment, and in-the-wild images may contain sev-
eral visible layers; in such cases, our single-layer physics
may not fully capture the observed dynamics.
• Extreme accessories and trims: heavy buttons, zippers, or
appliqu´es are not explicitly modeled and can lead to local
discrepancies between simulated and real wrinkles near
those regions.
• Visual Ambiguity: While we focus on the task of image
to garment and use the visual cues available from an im-
age, there exist ambiguities that one can only resolve by
observing the garment in motion.
These cases suggest interesting future directions such as
explicit layer reasoning, accessory-aware physics modeling,
and leveraging multi-view or temporal cues when available.
