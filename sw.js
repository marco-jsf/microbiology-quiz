/* Service worker: makes the quiz installable and usable offline, and lets the
   page ask before it switches to a new version.
   · Every file the app loads is precached under its git blob hash (the list
     below, written by tools/build-sw.mjs). A deploy changes the list, so the
     browser installs the new worker next to the running one. It downloads only
     files whose hash changed, as "file?v=<hash>" (a URL no CDN has a stale copy
     of), and rejects any download that doesn't match its hash.
   · The new worker then waits; the old one keeps answering from the old files,
     so the page always sees one consistent version (also offline). js/pwa.js
     asks the player; on "Jetzt aktualisieren" it sends SKIP_WAITING, the new worker
     takes over and the page reloads.
   · three.js and the Firebase SDK (pinned versions on CDNs) are cached on first
     use. Requests to Firebase's servers are never touched. */

// <precache> written by tools/build-sw.mjs from the committed files – do not edit by hand
const VERSION = '561b2b7dc332';
const ASSETS = [
["assets/birds/blue_macaw/Blue Macaw-Chew.json","3b3b3cdb93f17e92db183fb50a79f1712b9a3f7d"],
["assets/birds/blue_macaw/Blue Macaw-Chew.png","db73bc89120f0108c7c08ad0df9a951c4cf0de74"],
["assets/birds/blue_macaw/Blue Macaw-Fly.json","97340d94bbd6f2c44483cc35a3ec70aa3314285e"],
["assets/birds/blue_macaw/Blue Macaw-Fly.png","c315668e910126e1cec8be74d58eb40c8da53f8f"],
["assets/birds/blue_macaw/Blue Macaw-Idle.json","86557ab13ae2635957f2430ed0e4de8668ec58f5"],
["assets/birds/blue_macaw/Blue Macaw-Idle.png","3ebe8f82599af6914e4918c8c61b915140e4305d"],
["assets/birds/blue_macaw/Blue Macaw-Jump.json","22518a39c369811c6df19c98e376bf2f2e56bbac"],
["assets/birds/blue_macaw/Blue Macaw-Jump.png","89ddc7d5507a68dba178cee1a5e2d2bacc84d783"],
["assets/birds/blue_macaw/Blue Macaw-Peck.json","6c92eeaff605138dd815b01b2a0615fff8d2e956"],
["assets/birds/blue_macaw/Blue Macaw-Peck.png","1ebedb0aa446e3e92fddd7c0de31d9a10db5b1a5"],
["assets/birds/blue_macaw/Blue Macaw-Walk1.json","0010d02e1e6cd0cee1f62d06e3adddb247e36a45"],
["assets/birds/blue_macaw/Blue Macaw-Walk1.png","ba4246ebea173645988c64b8ac75b21c9f7dffb9"],
["assets/birds/blue_macaw/Blue Macaw-Walk2.json","1478e055b8fd4e9202bddfa063176f64c16a58a0"],
["assets/birds/blue_macaw/Blue Macaw-Walk2.png","186712b608e65f6cf771c7b9fc3ef4dbddedaf74"],
["assets/birds/budgie/Budgie-Lutino.json","d7c00f415a576c0eb06574dd1ea12a01f5226f31"],
["assets/birds/budgie/Budgie-Lutino.png","b3bdbf45057bd05a2cec3fb492abdf805d0f22fe"],
["assets/birds/budgie/Budgie.json","f0e19014a4412a43f5b56a2f0fbed451ca40bbe6"],
["assets/birds/budgie/Budgie.png","7d62605b772b806e9c28ddf1872231e647296051"],
["assets/birds/caique/Caique.json","6a446cdd14499cd9d57fd10e2f1a00fe51fcd69a"],
["assets/birds/caique/Caique.png","35bc34a5dc7a25199e2feed921098cff2ae99838"],
["assets/birds/cockatiel/Cockatiel-Lutino.json","df7e6c66c76308b0e6658927584e78a52fc9f116"],
["assets/birds/cockatiel/Cockatiel-Lutino.png","2da8de4f58f96174b7e0cb6a0ecf185a318237b2"],
["assets/birds/cockatiel/Cockatiel.json","5a2f8524090a1fab2377c586ba2e40c88d2224b4"],
["assets/birds/cockatiel/Cockatiel.png","59ce5ddf58bbe6e72015384d31665b477442db29"],
["assets/birds/cockatoo/Cockatoo.json","d5dfbc1c4fef2f53b4be6fb22e0cb18d59e4cb44"],
["assets/birds/cockatoo/Cockatoo.png","ddec4874cac0cfec922259cd3bac7457cd163831"],
["assets/birds/collared_dove/Collared Dove.json","8dea463b5a59bb1c8010e83f86827bb4608f3efd"],
["assets/birds/collared_dove/Collared Dove.png","c920115fa862ae2436041479e2f4a7060957dbc1"],
["assets/birds/crow/Crow.json","0c6429653e2bb1b0f9c10465835261338148e24e"],
["assets/birds/crow/Crow.png","adc4d6a9a557ff90bce5ed5929e3de93c5f37001"],
["assets/birds/flamingo/Flamingo-Eat.json","a3457adb5e1c47b46d0b403a1c710558eac50db3"],
["assets/birds/flamingo/Flamingo-Eat.png","53eda060260e40b2434139925489c9836c1380f3"],
["assets/birds/flamingo/Flamingo-Fly.json","33202b125961360d2ee4d5deee835dde81074516"],
["assets/birds/flamingo/Flamingo-Fly.png","b32da7677d98d00f101623bb663cefaa82616c2e"],
["assets/birds/flamingo/Flamingo-Idle.json","089f37fa2fa7b3ccb96309e6858e9d80415bea72"],
["assets/birds/flamingo/Flamingo-Idle.png","a772412804310708d594bb4cfb8fda174927070f"],
["assets/birds/flamingo/Flamingo-Jump.json","46d7fb5a31570488c55d8ba8a6c60159fa10a55d"],
["assets/birds/flamingo/Flamingo-Jump.png","58fddb87e0d1c7f74058d0ac86b3f409fa2f2291"],
["assets/birds/flamingo/Flamingo-Peck.json","f9a3328245ed7bbe2050b0a704540fba943ab242"],
["assets/birds/flamingo/Flamingo-Peck.png","9d89e58e290edca4366654de863f85afb22cc66f"],
["assets/birds/flamingo/Flamingo-Walk.json","20b6776fd518d6cfcf24ee677e57443522bfb371"],
["assets/birds/flamingo/Flamingo-Walk.png","45e7d4b4bb3e79220148292535edb6658600f24c"],
["assets/birds/kiwi/Kiwi-Idle.json","e13220d98c5d655a50af991891e0577d79823afc"],
["assets/birds/kiwi/Kiwi-Idle.png","d58b4fc52167379beb78e7ac8eda87b32cde68db"],
["assets/birds/kiwi/Kiwi-Jump.json","cfde61f08f3214ac0cb5c026463f440399df3c09"],
["assets/birds/kiwi/Kiwi-Jump.png","9f1541d15a28cdb0f2e080a9de9c7e56365f85ea"],
["assets/birds/kiwi/Kiwi-Peck.json","7f403ee5085934f15a815c379e36f1bff67edefd"],
["assets/birds/kiwi/Kiwi-Peck.png","2ac57767f828ecb40896a24f12ca02759d53d9f1"],
["assets/birds/kiwi/Kiwi-Run.json","7903a85cd274b9170876f8aed608ed6786d3681c"],
["assets/birds/kiwi/Kiwi-Run.png","b0b5f82425aaaed06d034152e6e892430ca32827"],
["assets/birds/kiwi/Kiwi-Walk.json","0017209873005e9f531a03594c549f1e1a788819"],
["assets/birds/kiwi/Kiwi-Walk.png","b56a9addde3878b92cfc68d2b87ac2ca08b9da1e"],
["assets/birds/peacock/Peacock.json","8fd55739e4e4fe722c383dadd0bca966fd511b2e"],
["assets/birds/peacock/Peacock.png","b6cee247cd745d7b837c6eb0892c71414aedb027"],
["assets/birds/pigeon/Pigeon.json","dda1b081e66cd755621812f27d8050e78aaf4957"],
["assets/birds/pigeon/Pigeon.png","bb6ad15751a41d0881ef601c1533bb156b97daaf"],
["assets/birds/shoebill/Shoebill-Click.json","113e7271e8b62442909826671c6a264e948525ec"],
["assets/birds/shoebill/Shoebill-Click.png","313bd63ea71785f51a4affb80189662b837e2afa"],
["assets/birds/shoebill/Shoebill-Eat.json","025ce84556c076d3e7c09a72778900b5a4b071f6"],
["assets/birds/shoebill/Shoebill-Eat.png","995742a2f38bf11f27f588d70e101dae6d55dde5"],
["assets/birds/shoebill/Shoebill-Idle.json","855d0d431d13d0645d9ca76190bb6d52f407b0e2"],
["assets/birds/shoebill/Shoebill-Idle.png","6d6d5f9ef2651f4ee74dc41fb73200dab5b07512"],
["assets/birds/shoebill/Shoebill-Peck.json","e7d12daae0879b4a2d822df4ceab38ebb4c2fa7c"],
["assets/birds/shoebill/Shoebill-Peck.png","5ba65df81ce6745e00be7f0c789d0b91cf9a5a73"],
["assets/birds/shoebill/Shoebill-Walk with Bow.json","1abe70a42c325fea0eb2695c001a3dcb554c1bd8"],
["assets/birds/shoebill/Shoebill-Walk with Bow.png","b9c41a4796f2b4f5966bbd983feb77c5aa197962"],
["assets/birds/shoebill/Shoebill-Walk.json","9d54a8eea4855c8fd65c808fb474c79ccae7303f"],
["assets/birds/shoebill/Shoebill-Walk.png","93b6d875b5d1d07ee1bef0dbbb23a409a8b7ee2d"],
["assets/birds/sparrow/Sparrow.json","7ee4f2783295a1b85835edcdcfa9c9a7e5b8c61b"],
["assets/birds/sparrow/Sparrow.png","5014d5aaffd26a7b9964615fcab2b0159c3657b3"],
["assets/birds/toucan/Toucan-Chew.json","5682b690c1aaf3efd45209c77722b9fbae6d6165"],
["assets/birds/toucan/Toucan-Chew.png","6353a255b0916edb7dfb9655d78ed30a68d4b0f1"],
["assets/birds/toucan/Toucan-Fly.json","b078c242c6c6a44b45eb59166133e84dc5d295f4"],
["assets/birds/toucan/Toucan-Fly.png","3dc6618866d1e050fe78045a5013304c038bef4a"],
["assets/birds/toucan/Toucan-Idle.json","b57d52fd2e998b3e1a5c7e8f6f783f7919163003"],
["assets/birds/toucan/Toucan-Idle.png","ee62b1c12a3cadc3b283b159e177b069377c4652"],
["assets/birds/toucan/Toucan-Jump.json","e922756a836cfa27cc0736bae5706a0484ee4c59"],
["assets/birds/toucan/Toucan-Jump.png","51b3831cd3089d4fd27134171c49871b190df65c"],
["assets/birds/toucan/Toucan-Peck.json","2c052ac01592509aadfb2d6ab8d98a08bb26b6bf"],
["assets/birds/toucan/Toucan-Peck.png","e3224fdbbec3d189736cc7228e2b6b4b7dc0b387"],
["assets/birds/toucan/Toucan-Walk/Bounce.json","9d626df4128d690f8c99c02b05f54abf5f119dad"],
["assets/birds/toucan/Toucan-Walk/Bounce.png","49e9260c85f247d600c98f00e7b80de95d0dd5d8"],
["assets/brand/unitori-white.svg","5c1ed1222bedf0305302400252afc9104d00dc33"],
["assets/brand/unitori.svg","d7362d8109ecaee6bd363e19ac0cab2006f5ffc8"],
["assets/figures/vl07-gaba-struktur-stem.webp","51d22e69780934f4858b8865224264988a467d58"],
["assets/figures/vl07-serotonin-zeichnen-answer.webp","c1ad6a6772050fb8c8f43bf10c3f21235246272a"],
["assets/figures/vl07-struktur-name-stem.webp","5bdc0471ae328e7dae9c45de5f4a27142c824c2b"],
["assets/figures/vl07-struktur-synthese-answer.webp","8620f49049b549fece15a143e745c148966067bb"],
["assets/figures/vl07-struktur-synthese-stem.webp","5bdc0471ae328e7dae9c45de5f4a27142c824c2b"],
["assets/figures/vl10-struktur-noradrenalin-stem.webp","476f1f535d69c404e8eb322ab1c9de41cfdeb732"],
["assets/figures/vl11-arachidonsaeure-struktur-stem.webp","0b94c66b1a54721459eb977b431bb14d503b366a"],
["assets/figures/vl12-eeg-fokal-stem.webp","fdb3245ccac7f7a9abbd130193d06d298d2d839d"],
["assets/figures/vl12-eeg-generalisiert-stem.webp","05330e753deb305efbe2b2c7f697c176352e97c9"],
["assets/figures/vl12-hyperpp-paralyse-stem.webp","75b1fe124061bfe1643727813af45b961e4528ad"],
["assets/figures/vl12-scn2a-stammbaum-stem.webp","0d3b7b3faa994d0dcd454bf4ec00e5bcaee7b3de"],
["assets/figures/vl13-richtungsselektivitaet-stem.webp","aa6efae4bc4ccd2aba4fd47c28dc7354a639d0f8"],
["assets/figures/vl14-hermann-gitter-stem.webp","e35ce5e3b99175290dc04734bade1d4c67f97a13"],
["assets/figures/vl14-ortsfrequenz-illusion-stem.webp","78b55728da3f4f663b7bf7291a6c9883b80b2943"],
["assets/figures/vl16-telencephalon-anteil-stem.webp","83787823d0c4bfd81dfd1fa480a07be66b7f5137"],
["assets/fonts/PressStart2P.ttf","7699f1f709178d2d8cfbced0a6774bf15fee890e"],
["assets/fonts/fredoka-latin-ext.woff2","61e74bef99b7c5c5ef94b8c7bdeb2877ceada233"],
["assets/fonts/fredoka-latin.woff2","9c9c082647b64110ba77e12f463668804173e0bb"],
["assets/fonts/nunito-latin-ext.woff2","584a55b1cde720696d9c49e533f4cc63f8d88316"],
["assets/fonts/nunito-latin.woff2","e1188184cb73bf77d4e7896f739ad64b38f61bd9"],
["assets/garden-background.png","316390941bd746414a7530f19ad8468c97e828de"],
["assets/garden-preview.jpg","8635b18655614c484990d1fbaee9972d2322937e"],
["css/account.css","81809bf7a6ce838320c94e517fa794805717b66c"],
["css/base.css","5577eadc2972cab320a4ae7639a4219ef8fed561"],
["css/fonts.css","77ac3a7dc8013a9914cf3746f860965c3ef62541"],
["css/garden/garden.css","54547266fab035c71d0892034ef86e9e2027e4b6"],
["css/garden/hatch.css","a4e0a6081a1962187681d614429920fa66dfc9a5"],
["css/garden/scene.css","5619b14ddca952fde927fa51ceda64163e32da72"],
["css/garden/world.css","169bbdf5b39014f433c661df156df885ccf527f0"],
["css/mascot.css","1e3707a3cce602f4e8a360509a6c7f3d0e61d745"],
["css/onboarding.css","bc46710fe6fd0188b733f5c6221104d5bb4985ac"],
["css/screens/courses.css","2c22b0380c28f719a7e121bcefec44c1431bd8e4"],
["css/screens/done.css","9b3bc3f61d13fbd96cfffafcd3c9b786b583c14c"],
["css/screens/garden.css","112a7ce34d05449dfe90d2ea151ce1291773f2a9"],
["css/screens/label.css","e53f0f7d76a1539ed36d0a7a5efdd2a36e84dc12"],
["css/screens/lesson.css","c60c157fac6d2cfd938d68f68e7798a2ab37c1f8"],
["css/screens/path.css","24abb0a0a7d753ef8054c527049014e1fa3a8a86"],
["css/screens/practice.css","9244e728aec592dda4dbc8752c528b26b1dc448e"],
["css/screens/progress.css","347c4fb79b008a612ca402c0ce9bdac86fc41e85"],
["css/shell.css","e6363cb6e9b8722743d0f0c1b1725c96821c1867"],
["css/tokens.css","6204bf7630022ef1478ec8be9d276be5fe9ff25c"],
["data/courses.json","8bd221e072d064faa0679b03106f639b91bc251d"],
["data/neurobiologie/vl01-neuroglia.json","3aff8d48c8f11bfc69aec65112f0eef761501807"],
["data/neurobiologie/vl02-neurone.json","54f4a209f67e7ffc1a2ab6f787b900781e154f22"],
["data/neurobiologie/vl03-energetik.json","b45ddcdd0600262c5d3f21afb51894fa875b597a"],
["data/neurobiologie/vl04-stammzellen.json","9ae74b4cc636e9100903abb3fb0076c0e8c71125"],
["data/neurobiologie/vl05-entwicklung.json","e91465bfe2c231c8ded17f00943222ece7cc21f3"],
["data/neurobiologie/vl07-neurotransmitter.json","ed83d565d3c701b0095c1c76976daa29f831749d"],
["data/neurobiologie/vl08-gaba.json","88b8425c5ffb6ebd3e93e97964534072d15418cc"],
["data/neurobiologie/vl09-glutamat.json","52ce0edf1433b3803860ba6f8ff0ff5c32643729"],
["data/neurobiologie/vl10-dopamin.json","4d46ca76997d46b1729801408431882c98be4845"],
["data/neurobiologie/vl11-neuromodulatoren.json","bf59f3d5f0f4d1c1e31c315b9051c3d3e69e81e2"],
["data/neurobiologie/vl12-kanalopathien.json","27d5ca287bd137a9c78ec8512570c84a8b0e73e7"],
["data/neurobiologie/vl13-sehsystem.json","1331a45d9d83f17dbc5022cbc88390830e35c4df"],
["data/neurobiologie/vl14-wahrnehmung.json","9a63f580fcf9cbf818f491fe580490c264198580"],
["data/neurobiologie/vl15-schlaganfall-tms.json","d1c13eec4cf219c83f42fa0c87f0b767766203d4"],
["data/neurobiologie/vl16-modellorganismen.json","5cd2de525101b58c159c40b08dc374bd895ca5fa"],
["icons/apple-touch-icon.png","e48cfe675f596e02e6daf307034a5b5374356706"],
["icons/favicon-64.png","e0869f88a06512874a8a6276d60d03090cae2aa4"],
["icons/icon-192.png","71c3deb1207904b25b33ccc25cf266ecc74383dc"],
["icons/icon-512.png","4c33c6eac8394b2c97b002ec57b4f2b1c80f956b"],
["icons/maskable-512.png","cf282c7299060f3e7c9ea833ce02441b46dbccd5"],
["index.html","f40dc28014297a3257082025820a7fda3f18c411"],
["js/app/app.js","c43c88252ff4346092a91f3b4d93a783537aa966"],
["js/app/layout.js","c2956918b8e3c163bba554bb7beaee96213a389b"],
["js/app/router.js","90b01bad9d8b5ed50cc8e8575ce570617a4541ac"],
["js/app/shell.js","0931dc79713dff19d505c1dbb4ff6213a3526aaa"],
["js/cloud/account-ui.js","07ec55a43fec169b7cf7e0e49ebccf03ef7f9288"],
["js/cloud/config.js","fb11db85c078365035065f8d3388812c87e3c238"],
["js/cloud/onboarding.js","89c2eb1aaa4fd8bb4b6e9e76e0ad7314a7a81d39"],
["js/cloud/saves.js","d87d8f357bde7c1898011204e3cac1be93d1dd10"],
["js/cloud/sync.js","973a30a2cf7ac10f7098eb893a8f2a4fa1449825"],
["js/core/activity.js","c2ac66ea04ae85c3ba73fc07231dd84093debc1c"],
["js/core/keys.js","6f5ff1997d2838540ebfc5a664b12eff98c99af0"],
["js/core/rounds.js","f6427b377e554df756ad61daab380d41daa28928"],
["js/core/scoring.js","2ec302f3ac6408f5fda7b24abc8907ba048dfeae"],
["js/core/srs.js","1bd11ab300697840b068ed1bd6c0253e564668dc"],
["js/core/stats.js","50b5cbf1e12d0b1b814a24eb364fcbb9009ecb1c"],
["js/core/storage.js","df31afc6342765356366e2edc81fc1d4b7852501"],
["js/core/wallet.js","844c23814531652513443e27de940ad89eb0e57d"],
["js/courses/loader.js","17609d965b8c5fb0096650d8ff3cc29d725dfb31"],
["js/courses/registry.js","ce665d4dbd52c39247233bb370553739c05f0ded"],
["js/garden/art.js","266e6ad3d253597ab3c1e07baea79e735e6b5dc2"],
["js/garden/data.js","c99177cff0e9e4fb6f64746c36b983fa8d76bf2d"],
["js/garden/hatch.js","211ce1573608793a4df6df6a3175e24dc4347e92"],
["js/garden/scene2d.js","6596e797422d1c02713af173ff73a324ccc74d19"],
["js/garden/scene3d/birds.js","4072d2ad9430b2c9c3e80585e55febba8a4a3fed"],
["js/garden/scene3d/config.js","f0c3059dd81890dd4401528f8a9a1cffd875c93f"],
["js/garden/scene3d/decor.js","074f20c85a982e6eed366a11d9d2dd7386baec4a"],
["js/garden/scene3d/eggs.js","d06146946754f02227d994313a5e929cdb966e84"],
["js/garden/scene3d/fx-extra.js","ac0eebf57d6095c0db3eeceb170ff5e25402fd7a"],
["js/garden/scene3d/fx.js","1387a595b5826f5288c0f0a0cc5cccd31841ad5c"],
["js/garden/scene3d/pixelart.js","93cd93241f38532bf00bb54f61eb2b66859ceab4"],
["js/garden/scene3d/post.js","4469a04f9d36bf9f7cd7d1c7f68e6a2743e22a8e"],
["js/garden/scene3d/scene.js","6c85401c9f1a29d03298951eabbad215bc7fb4fb"],
["js/garden/scene3d/sky.js","075f8494cebd178db596a4e3cb8ab9ddc5d816c9"],
["js/garden/scene3d/sprites.js","0693a7b6432dc3685b7a64059293ffd66a532a5c"],
["js/garden/scene3d/util.js","a654647891bd98ce2b9482a74639c1b5b65a9a8f"],
["js/garden/scene3d/world.js","89470dc0a2cad8d4bd8459a94483b66f3bd87771"],
["js/garden/shop.js","e64e9b2812b57ce665699ecaa31d23f15f91e7ad"],
["js/garden/sprites.js","ed93bbb2d2751bede42b785e5a3833c5cd321568"],
["js/garden/store.js","9e078e57e6a11b71dd7dba5253f430b4bbeaa65d"],
["js/garden/ui.js","0319dd62d325f70660e4310e1037a8718d3909dc"],
["js/garden/variants.js","ab878dcad739b7053cbc524255ace0c4e13467ec"],
["js/main.js","2139ae78d954c4093d72837ce608af412426fe76"],
["js/pwa.js","c4f3d944c197a064f7ed004bf7aefb9f263d344b"],
["js/quiz/session.js","d6e450aee89995be73f11d7c93128334a215cc36"],
["js/quiz/types/choice.js","829ac5b2056ef06575515b98b83c4810f32f1bee"],
["js/quiz/types/index.js","f6c5b4cbe53fad03aa34ea19a3c0f41b0c405def"],
["js/quiz/types/label.js","a5650fe897fca88602b3d301c254f4a3bba5164d"],
["js/quiz/types/open.js","f03fc2f49367fa5534e1b796dfa5de8b21ea2a2f"],
["js/quiz/types/order.js","2f5b1b05bc40a7def74e8c94601590562bff8b33"],
["js/screens/courses-sheet.js","5ce3ea861f6d451f404ad8f7d62672437296ec87"],
["js/screens/done.js","3b81b1add8f33c910b642a07c6482d2bf188d60a"],
["js/screens/garden.js","0999ed1e247b7c78d42fcb421b192d04f148a7c8"],
["js/screens/lesson.js","ee070ee77786564528b8f1e58b5bacf981cc3cb5"],
["js/screens/path.js","a9a20ccd790114748dbb5de786b492e69a67e502"],
["js/screens/practice.js","6569beb35d79346e0e611bb50130926dceaeab68"],
["js/screens/progress.js","5c7f1cfca076a3474c91a49ba01a134ea04bd7bf"],
["js/ui/components.js","5e131ae4ee3df1f212f19122f8774977e5a2a4c7"],
["js/ui/dom.js","9f05b5ffc2909b6abdb6f515c034ac1ddb13315a"],
["js/ui/icons.js","977cca6d550c9ed3958356c2ff2cf656cf8e3103"],
["js/ui/mascot.js","d953395cb19231c49be9d67d61162d5fb8c86eb0"],
["manifest.webmanifest","09b8b0f80ed27abb05d4f35c518985fb2d2a7242"],
];
// </precache>

const PREFIX = 'nq-';
const PRECACHE = PREFIX + 'precache';
const RUNTIME = PREFIX + 'cdn';
const CDN = [
  /^https:\/\/cdn\.jsdelivr\.net\/npm\/three@[\d.]+\//,
  /^https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\//,
];

const BASE = new URL('./', self.location.href);     // the app's folder, e.g. …/microbiology-quiz/
const REV = new Map(ASSETS);
const keyFor = (path, rev) => { const u = new URL(path, BASE); u.search = 'v=' + rev.slice(0, 12); return u.href; };

/* ---------- install: fetch what changed ---------- */
self.addEventListener('install', event => { event.waitUntil(precache()); });

async function precache() {
  const cache = await caches.open(PRECACHE);
  const have = new Set((await cache.keys()).map(r => r.url));
  const todo = ASSETS.filter(([path, rev]) => !have.has(keyFor(path, rev)));
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const [path, rev] = todo[next++];
      const key = keyFor(path, rev);
      const res = await fetch(key, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
      const body = await res.arrayBuffer();
      if (await blobHash(body) !== rev) throw new Error(`${path}: the server has a different version than ${VERSION} expects`);
      const type = res.headers.get('content-type');
      await cache.put(key, new Response(body, { headers: type ? { 'content-type': type } : {} }));
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}

// the hash git gives a file: sha1("blob <size>\0" + bytes)
async function blobHash(body) {
  const head = new TextEncoder().encode(`blob ${body.byteLength}\0`);
  const all = new Uint8Array(head.length + body.byteLength);
  all.set(head); all.set(new Uint8Array(body), head.length);
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-1', all));
  return Array.from(sum, b => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- activate (first install, or the player said yes) ---------- */
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keep = new Set(ASSETS.map(([path, rev]) => keyFor(path, rev)));
    const cache = await caches.open(PRECACHE);
    await Promise.all((await cache.keys()).filter(r => !keep.has(r.url)).map(r => cache.delete(r)));
    // only this app's old caches: other apps may share the origin (GitHub Pages)
    await Promise.all((await caches.keys())
      .filter(n => n.startsWith(PREFIX) && n !== PRECACHE && n !== RUNTIME).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

/* ---------- answer requests ---------- */
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === BASE.origin) {
    if (!url.pathname.startsWith(BASE.pathname)) return;
    let path = decodeURIComponent(url.pathname.slice(BASE.pathname.length));
    if (req.mode === 'navigate' && path === '') path = 'index.html';
    const rev = REV.get(path);
    if (rev) event.respondWith(fromPrecache(req, path, rev));
    return;                                          // anything else: the network, as without a worker
  }
  if (CDN.some(re => re.test(req.url))) event.respondWith(fromRuntime(event, req));
});

async function fromPrecache(req, path, rev) {
  const hit = await caches.match(keyFor(path, rev), { cacheName: PRECACHE });
  return hit || fetch(req);                          // still installing, or the cache was cleared
}

async function fromRuntime(event, req) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  // keep the worker alive until the copy is stored
  if (res.ok) event.waitUntil(cache.put(req, res.clone()).catch(() => { }));
  return res;
}
