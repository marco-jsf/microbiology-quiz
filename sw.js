/* Service worker: makes the quiz installable and usable offline, and lets the
   page ask before it switches to a new version.
   · Every file the app loads is precached under its git blob hash (the list
     below, written by tools/build-sw.mjs). A deploy changes the list, so the
     browser installs the new worker next to the running one. It downloads only
     files whose hash changed, as "file?v=<hash>" (a URL no CDN has a stale copy
     of), and rejects any download that doesn't match its hash.
   · The new worker then waits; the old one keeps answering from the old files,
     so the page always sees one consistent version (also offline). js/pwa.js
     asks the player; on "Aktualisieren" it sends SKIP_WAITING, the new worker
     takes over and the page reloads.
   · three.js and the Firebase SDK (pinned versions on CDNs) are cached on first
     use. Requests to Firebase's servers are never touched. */

// <precache> written by tools/build-sw.mjs from the committed files – do not edit by hand
const VERSION = '2916e7acc906';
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
["assets/figures/vl01-astro-aufbau-label.webp","2a974f8d9aa4ee73ab6603974b83780dea4c2568"],
["assets/figures/vl01-astro-ursprung-label.webp","33a1a9ee2ae78637d1153606e154f6e0831161eb"],
["assets/figures/vl01-bhs-label.webp","9d5a53a45f6cab2d94b973c92d72c9f0b27dfa2c"],
["assets/figures/vl01-glia-zelltypen-label.webp","ac8699c6b35199616c749b25a03374aa93e2b415"],
["assets/figures/vl01-myelin-querschnitt-label.webp","1d44a878d1a469ae99ec6444ad04242516f131cf"],
["assets/figures/vl01-myelin-zusammensetzung-label.webp","c8cf6dbcfede17335ac426432d11f36354703761"],
["assets/figures/vl01-oligo-metabolik-label.webp","1604d972cf4f1d332e7473ecf79a1eee79a0484e"],
["assets/figures/vl01-tripartite-synapse-label.webp","4eed144fecbbd50bca24f7b90788201bbfda7e75"],
["assets/figures/vl02-ais-label.webp","20e667b6561a99c04d7921ac9e63de1d5f272ad8"],
["assets/figures/vl02-ca-quellen-label.webp","ceb3079ad625477c9830a1884102b6e800a19343"],
["assets/figures/vl02-docking-label.webp","50c6b16f8c7910beab2037fbec9d148836f47d03"],
["assets/figures/vl02-motoren-label.webp","c0f094687262a080bbcd02da7a6a8912895fc37a"],
["assets/figures/vl02-psd-label.webp","01b17e0c811f925275d0f7e48968eb19fde14ad6"],
["assets/figures/vl02-spines-label.webp","d6585374997f722b47ef49c6c9c131d6f5c2aca5"],
["assets/figures/vl02-zytoskelett-label.webp","7757ffdb98dbca63eec88efbde4ad175676403d4"],
["assets/figures/vl03-atp-label.webp","46dbfe2d7fc22b50551981290b6b5a4d9dd92024"],
["assets/figures/vl03-energie-aus-nahrung-label.webp","ff91325c6ac8e8c0530c43e67ffa2e49cefc2810"],
["assets/figures/vl03-energiequellen-label.webp","5163e386c647ba268b9fd751517f3ba8819edadc"],
["assets/figures/vl03-glykolyse-tca-oxphos-label.webp","39fda329d0291530d0aa84e4ae237bc8b6c72011"],
["assets/figures/vl03-gsh-label.webp","44de0a58447491d0640c5af9eaec3cc637ba47ba"],
["assets/figures/vl03-laktat-shuttle-label.webp","581f19decd52f745e8932658124c1e11bcc2528f"],
["assets/figures/vl03-mito-aufbau-label.webp","f904f67d66863d8d20307341456f84d9b9567679"],
["assets/figures/vl03-ppp-label.webp","2f2608da2cfca3f364c8654b3a7935c043234359"],
["assets/figures/vl03-pumpen-label.webp","9ef189cb08b5492fd25f2375a0170b64f9683210"],
["assets/figures/vl03-ros-quellen-label.webp","24a99764970741f0f8a9b30766c01068ebd0603e"],
["assets/figures/vl04-es-schema.webp","fb4535be27179713a4be0221422fd1d6182e3e09"],
["assets/figures/vl04-nischen-schema.webp","0dc077dc1487ff76e34436da34512f674490d037"],
["assets/figures/vl04-svz-dg-schema.webp","521fd75d0e7b91664a282c54135748ce6c6c2926"],
["assets/figures/vl04-teilung-schema.webp","20c57e8836bad0d769cc5a3baf3dfeef0a45890f"],
["assets/figures/vl04-waddington.webp","6eb8036b353a222e8955853e33c209ec0dbdbcda"],
["assets/figures/vl05-bmp-schema.webp","7c2494086521d52a58270a22bfcb8418c699e1c0"],
["assets/figures/vl05-dv-schema.webp","b5efd29b7dfd278f04231d197ea56e047b357f8e"],
["assets/figures/vl05-hirnblaeschen-schema.webp","5e5c08bcdbc1627a402f877e528a31ced03d1fab"],
["assets/figures/vl05-nc-schema.webp","e8a988ab5074e8755b7055bd9aecdf0b3dad589a"],
["assets/figures/vl05-neurulation-schema.webp","9106a758ffeae434067cd7e119a0c6cc813822f6"],
["assets/figures/vl05-rg-schema.webp","1b564c2348f9d58b1d2fdc61f81ce63dda3b2e9a"],
["assets/figures/vl05-rk-schema.webp","b6aa02c9ba38911535d72c352e08e179afb1a921"],
["assets/figures/vl05-rueckenmark-schema.webp","2740763854010a7c4ebd28efaeb9232a743e2937"],
["assets/figures/vl07-ach-label.webp","cab976d936808aaabfd930e8ce6bad8133a25796"],
["assets/figures/vl07-gaba-shunt-label.webp","69695a6598fba696dc600a40e883fbe7d74ed371"],
["assets/figures/vl07-gaba-struktur-stem.webp","51d22e69780934f4858b8865224264988a467d58"],
["assets/figures/vl07-glutamat-recycling-label.webp","3c171a4f47174ea1f87afac064a29db0247603f5"],
["assets/figures/vl07-glycin-synapse-label.webp","2fc53776f9ee23a3305e60731c048e63cfa7bf4d"],
["assets/figures/vl07-serotonin-synthese-label.webp","142138586821c96168d4949598411e4f2cb1a104"],
["assets/figures/vl07-serotonin-zeichnen-answer.webp","c1ad6a6772050fb8c8f43bf10c3f21235246272a"],
["assets/figures/vl07-struktur-name-stem.webp","5bdc0471ae328e7dae9c45de5f4a27142c824c2b"],
["assets/figures/vl07-struktur-synthese-answer.webp","8620f49049b549fece15a143e745c148966067bb"],
["assets/figures/vl07-struktur-synthese-stem.webp","5bdc0471ae328e7dae9c45de5f4a27142c824c2b"],
["assets/figures/vl07-strukturen-label.webp","4919e8975782d01fe6c5463087568ea8fea68856"],
["assets/figures/vl08-bzd-bindung-label.webp","35465d074e0c352f443c4f4c84905bcdc0712b9d"],
["assets/figures/vl08-gaba-switch-label.webp","5db5e29dbccc34e089b4659149e134e084d13c4b"],
["assets/figures/vl08-gabaa-untereinheit-label.webp","50ed1e648487b39926a44b2a2cd97f73bf70a678"],
["assets/figures/vl08-gabab-effektor-label.webp","5918c6ee25453c7ca4ad67ee7d9e71d9313932db"],
["assets/figures/vl08-gabab-heterodimer-label.webp","abbc867eae6e9980085494594cdb5f69e9c1ed7e"],
["assets/figures/vl08-gabab-summary-label.webp","3882f51a224cb1a44f772d482f96ba900838ef6a"],
["assets/figures/vl09-genexpression-label.webp","b60d26d14ddd72c0e81f06db24ca468779ff6c3e"],
["assets/figures/vl09-mglur-klassen-label.webp","18e5b997b6a5b3f3fdc7cb4fa99556c3d4a1d4fb"],
["assets/figures/vl09-mglur-struktur-label.webp","319acfad3b1ecb7808361e6c98682dddc6da1257"],
["assets/figures/vl09-nmda-label.webp","399aa708e3bb6ac0d61370265423e7b71abc9120"],
["assets/figures/vl09-pip2-label.webp","8fdb4bc7090330c08ef766f8da850a1004a78dc7"],
["assets/figures/vl10-abbau-schema.webp","10cde179915005c3d38db823b0cc2e00c76375d7"],
["assets/figures/vl10-bahnen-schema.webp","eefbaa3836870d651669a09eb08c8eee575b986e"],
["assets/figures/vl10-belohnungssystem-schema.webp","dc0dfeaf5733c3effe690caba4972745363f400c"],
["assets/figures/vl10-signalwege-tabelle.webp","3f2fddd433d009f70ff919ddd7fe362c0ae58108"],
["assets/figures/vl10-struktur-noradrenalin-stem.webp","476f1f535d69c404e8eb322ab1c9de41cfdeb732"],
["assets/figures/vl10-synapse-pharmakologie.webp","cbb3379283d68d7f5f0610de1912c95f906cfd82"],
["assets/figures/vl10-synthese-schema.webp","aa693823ebd5ac73bda85c573e7d00bbadf134b7"],
["assets/figures/vl11-arachidonsaeure-struktur-stem.webp","0b94c66b1a54721459eb977b431bb14d503b366a"],
["assets/figures/vl11-eikosanoide-schema.webp","68fd74c1515048ebf1b22724d8e5a13cb329985e"],
["assets/figures/vl11-neuropeptid-synthese-schema.webp","53b27af51e003ad4fbb668f9cd80308589384d16"],
["assets/figures/vl11-no-retrograd-schema.webp","3cb2606231a5957fe1ba44d4d1819c76be179503"],
["assets/figures/vl11-nos-reaktion-schema.webp","fed1010387cd0fc89ad26ff10b15f23f4b059ff8"],
["assets/figures/vl11-pge2-signalweg-schema.webp","beaa9a38c003804245debc07c34c33518d8777a7"],
["assets/figures/vl11-phospholipasen-schema.webp","7dbc234d113036c034fda0331e45c28c2856226f"],
["assets/figures/vl12-ais-label.webp","31a0b0bed1ac973bb389a0536afdd17e5dfb8e73"],
["assets/figures/vl12-bedeutung-label.webp","f92ed7f22394917e529fb8cb9b9f3e36bf8635c1"],
["assets/figures/vl12-benigne-label.webp","50c0d8c2af381cc0894f5ba0356ec70e700f135a"],
["assets/figures/vl12-de-novo-stem.webp","ca84e7a6b969933d971c8832fa41e664cc95c9e9"],
["assets/figures/vl12-eeg-fokal-stem.webp","fdb3245ccac7f7a9abbd130193d06d298d2d839d"],
["assets/figures/vl12-eeg-generalisiert-stem.webp","05330e753deb305efbe2b2c7f697c176352e97c9"],
["assets/figures/vl12-fhm-label.webp","da19ab229860a4f3a79c5a6b41faa8fa75f0ef4d"],
["assets/figures/vl12-gating-label.webp","c843880f17e12dcf6b8eaae94cc29c73b9d67821"],
["assets/figures/vl12-hyperpp-paralyse-stem.webp","75b1fe124061bfe1643727813af45b961e4528ad"],
["assets/figures/vl12-k-pore-label.webp","197c2ab613d78a2ecb1fa68641a7bf1a8c8b7b7b"],
["assets/figures/vl12-patchclamp-label.webp","01c6224f47b7e90437fcac905974cdbc5eee145f"],
["assets/figures/vl12-scn2a-label.webp","22df697362801dfcaf8d1c57ac5196c635d4dc88"],
["assets/figures/vl12-scn2a-stammbaum-stem.webp","0d3b7b3faa994d0dcd454bf4ec00e5bcaee7b3de"],
["assets/figures/vl12-sequenz-a29p-stem.webp","a3032a8d9ac9e09053b38c31a2400cd8f4964567"],
["assets/figures/vl12-struktur-label.webp","1b97f1a6be7276d1c61374f10055ac1543bf72dc"],
["assets/figures/vl13-absorptionsspektren-label.webp","80df0610c7e2bf141aecd99941a3c86addd1925b"],
["assets/figures/vl13-auge-label.webp","dabb7736f1facaf0589f5490bd54557c25c54686"],
["assets/figures/vl13-lgn-label.webp","85bc5e2924aa05e4b3799a121a52fad3ad2b3b4a"],
["assets/figures/vl13-netzhaut-schichten-label.webp","3f431dc57ca76f077529fc9c1533eeed5d6d2ff1"],
["assets/figures/vl13-on-off-label.webp","25be6bbc3965faac2aebda016e4a6a3b03b8fd43"],
["assets/figures/vl13-photorezeptor-potential-label.webp","5b170be5c26be2edb9bf8f5e8755d952d9111c51"],
["assets/figures/vl13-photorezeptor-verteilung-label.webp","d72703c99e1dc20e7de58a7e3eb9bf71cad34386"],
["assets/figures/vl13-phototransduktion-label.webp","ed44f91e6599d290511b7beebfe3dbea55cd98e8"],
["assets/figures/vl13-projektionen-label.webp","68c5e30cd67b47b17d7dae11e488e8ed7962ba56"],
["assets/figures/vl13-richtungsselektivitaet-stem.webp","aa6efae4bc4ccd2aba4fd47c28dc7354a639d0f8"],
["assets/figures/vl13-sehbahn-label.webp","7e5763e4a400464825b11c77ff5bc437a144c5af"],
["assets/figures/vl13-sehbahn-subkortikal-label.webp","7542bf8267899a664621f566bf2b2c63a6b6b46f"],
["assets/figures/vl13-sehzyklus-label.webp","c5cd7315702b408b80c95d2508589a91937cc51b"],
["assets/figures/vl14-bahnen-label.webp","c2994d157a09ce5f8b9ae5069846135c17495c20"],
["assets/figures/vl14-blobs-label.webp","aa0683e21ead8127b3d4e5ff402f43a31e54d298"],
["assets/figures/vl14-filter-label.webp","96ab9cd69fce37e734b77bf2aa1fad0c873f05a0"],
["assets/figures/vl14-hermann-gitter-stem.webp","e35ce5e3b99175290dc04734bade1d4c67f97a13"],
["assets/figures/vl14-kortikale-saeule-label.webp","a2dedbe870eaeeabed44f785a22f7a143b81a36e"],
["assets/figures/vl14-mpk-label.webp","d132feaabfa6b9f227ffad81a0b08371aba19873"],
["assets/figures/vl14-ortsfrequenz-illusion-stem.webp","78b55728da3f4f663b7bf7291a6c9883b80b2943"],
["assets/figures/vl14-was-wo-label.webp","fb5c114fdf7cc512967a6c27e2322259e3104585"],
["assets/figures/vl14-zentrum-umfeld-label.webp","44f47279d65a698a933199e3e9aa36cd40008944"],
["assets/figures/vl15-aktionspotential-label.webp","4423c77baf58c2aefac4587045f91bff850cff9f"],
["assets/figures/vl15-competition-label.webp","de5a3e24a472b5682a346c4e1dae4dd037ec3d28"],
["assets/figures/vl15-energieumsatz-label.webp","1ba8dcb4af506cbdbf9954c4e65a7f49b10e2c54"],
["assets/figures/vl15-hirnstimulation-label.webp","e677b3177b09d9fad435feb5ae00ab75c8e02703"],
["assets/figures/vl15-mediainfarkt-label.webp","47661dc4c835b64f55c1c4a243a2e327a1aafdfc"],
["assets/figures/vl15-schlaganfall-formen-label.webp","ab96aa9e34f94c3adcfe761b70daf4e70e1f5a87"],
["assets/figures/vl16-elegans-anatomie-label.webp","47f3c4cb22d556d61ecbaa42612131e84a8b8622"],
["assets/figures/vl16-fliegenhirn-label.webp","fdfe56800a21537d716fadcd05a90c8667fdae65"],
["assets/figures/vl16-insektenneuron-label.webp","fff8b4a1d7e1d335a09e2df8ed7540ed81aa76df"],
["assets/figures/vl16-larvenhirn-label.webp","adca88d7d03ed7fb2768af7ef20d60e5854d2515"],
["assets/figures/vl16-morpholino-label.webp","5e4cf3c6f94971d125d0b366a589aab7573a88e5"],
["assets/figures/vl16-neuronenzahlen-label.webp","f238079e3aa61c9466643d40a66c57b15fc4b7e4"],
["assets/figures/vl16-telencephalon-anteil-stem.webp","83787823d0c4bfd81dfd1fa480a07be66b7f5137"],
["assets/figures/vl16-zebrafisch-lebenszyklus-label.webp","2dff7ec639f7091f3f7a979274d1af2beafdda1d"],
["assets/fonts/PressStart2P.ttf","7699f1f709178d2d8cfbced0a6774bf15fee890e"],
["assets/garden-background.png","316390941bd746414a7530f19ad8468c97e828de"],
["css/account.css","525f08159274e4ca4fe5cd763db5ef0f11e8bbe1"],
["css/garden-scene.css","63c3c6012457fe0f974f6812641b9d1fb8011257"],
["css/garden-world.css","7f8aefce68fb30524b7aba664ba48357d6292873"],
["css/garden.css","b70f53f578c0afb377c46b0d2b1d33e679cb5229"],
["css/hatch.css","dbfd4bb6a2752680893256bbba7acd7379713f23"],
["css/mobile.css","530ea48882ad1de3de081a08b2e817683e03abd2"],
["css/styles.css","2e50439180b37f69dbb3962a83098c81f140a7d6"],
["data/vl01-neuroglia.json","4c1579d4b3a95a5b954d5ab945bb690c4d752490"],
["data/vl02-neurone.json","122f863d4a6c6c359c2d2d7181f4729219087925"],
["data/vl03-energetik.json","740a865c8b45057af46d05de0e95e26862627719"],
["data/vl04-stammzellen.json","2d970dceb181cb5a4442ede131e8ef5fd3615ecd"],
["data/vl05-entwicklung.json","ae0d7a6d952323dbcdb0b027ac6fb412b8d144e9"],
["data/vl07-neurotransmitter.json","b00e7ceeda7d907d650ccfb52d2ded4e7ab602b0"],
["data/vl08-gaba.json","11a4e8b29d0bf778c0a71056c6dfe4229547e00e"],
["data/vl09-glutamat.json","2816d529e0da7f2ccd9a0595dbe6c7d882308011"],
["data/vl10-dopamin.json","9e64bf12566fe353b5ee16f8f6de86501101afab"],
["data/vl11-neuromodulatoren.json","c35f9d5bd0f7d7cfe5c17eb4f9d7919279b12cb6"],
["data/vl12-kanalopathien.json","7395902df97a4659e65d06b657a742919742b973"],
["data/vl13-sehsystem.json","90221b10ca6b322522c0d62237ff012a674f4589"],
["data/vl14-wahrnehmung.json","78084f9b6b5661f5424d1a9714943186762174fd"],
["data/vl15-schlaganfall-tms.json","8dee38efeca778905e3959d703acc6685553ab1b"],
["data/vl16-modellorganismen.json","e98ccdeffd4f9d898c6e04f827745d4c35a492d3"],
["icons/apple-touch-icon.png","a136ced40eff3b20021f3bbaeac15e3b002fc4dd"],
["icons/favicon-64.png","aff53a483fe03f3138ba37bce1f2923ca5edc064"],
["icons/icon-192.png","0dcd1f4f513ca10151d7a7c275814327238817af"],
["icons/icon-512.png","55629e3b49bc131a8d7a9bdfdce02c6adb0f5880"],
["icons/maskable-512.png","01238137d50e9ff7961a2d2b2978fe13ab4f0735"],
["index.html","5f0beab87c517f33210e519dc318fe1fe7a81f35"],
["js/app.js","1bff92ed683f839db4f117970c7c3f80a72f62e4"],
["js/cloud/account-ui.js","84d5cb913c5edc8514ab4e1b351e3410b10e8d29"],
["js/cloud/config.js","fb11db85c078365035065f8d3388812c87e3c238"],
["js/cloud/saves.js","f5a120708a552dfb9f232f3f459b88c9ca476cd2"],
["js/cloud/sync.js","8c786432f4243b677fa7d14c1c974cff6291ef14"],
["js/data.js","7bdcc18ddaf48e77d2353aa3869d3253a59aff6f"],
["js/engine.js","d48ef9a61f21bec14d560669ac2c34578e1ba87e"],
["js/garden-art.js","26b0501cf2b9b2eaf9b7cc7072fcabc059891670"],
["js/garden-data.js","32b8d4952b2fed27645b4d53e5eb6906d0832a61"],
["js/garden-store.js","ffd293cb40cde9b8b0083fb48c251c2a85df2036"],
["js/garden-ui.js","d3a628cad6962e3e94c77073f770818b57b8f32b"],
["js/garden-variants.js","ab878dcad739b7053cbc524255ace0c4e13467ec"],
["js/garden.js","f16dc153bab5741d7a3def304e1ee6486f396817"],
["js/garden3d/birds.js","686e01bfb03f16b5b10aa3f3d8cdaae69cdd3d90"],
["js/garden3d/config.js","f0c3059dd81890dd4401528f8a9a1cffd875c93f"],
["js/garden3d/decor.js","79755cd3f9255a58c474741978fd458f0d627221"],
["js/garden3d/eggs.js","98b8ac9ffb82919367084ef56dd1f58fca849ed1"],
["js/garden3d/fx-extra.js","3487f7aa0ff6ae5fd48f2ac720e8b583e2b57d94"],
["js/garden3d/fx.js","bb812b29923abc129ea93d0f6c83b11f70cbebb3"],
["js/garden3d/pixelart.js","93cd93241f38532bf00bb54f61eb2b66859ceab4"],
["js/garden3d/post.js","4469a04f9d36bf9f7cd7d1c7f68e6a2743e22a8e"],
["js/garden3d/scene.js","0783f300c24c2ba26255fb3f490b4a8c284a24b9"],
["js/garden3d/sky.js","075f8494cebd178db596a4e3cb8ab9ddc5d816c9"],
["js/garden3d/sprites.js","0693a7b6432dc3685b7a64059293ffd66a532a5c"],
["js/garden3d/util.js","a654647891bd98ce2b9482a74639c1b5b65a9a8f"],
["js/garden3d/world.js","898677c8d4fa1f3be132724a63d38bf458c74cb3"],
["js/hatch-show.js","e039ea1d0861b03ee8815382c25dd0a602f3c8e2"],
["js/pwa.js","a73e0a2559bd083618c0204fa0add3e8bae6f8de"],
["js/qtypes.js","a5c384e14706c1c74066f4934ab99792fdf78229"],
["js/render.js","531df4422bac1720701cce07e80309f866d2f50f"],
["js/shop.js","8e8f942e978be6ab7ece209aa2965a10507fcbd2"],
["manifest.webmanifest","2826c7cc5cd63aa8299ac0541958b115e8e661eb"],
];
// </precache>

const PRECACHE = 'nq-precache';
const RUNTIME = 'nq-cdn';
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
    await Promise.all((await caches.keys()).filter(n => n !== PRECACHE && n !== RUNTIME).map(n => caches.delete(n)));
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
  if (CDN.some(re => re.test(req.url))) event.respondWith(fromRuntime(req));
});

async function fromPrecache(req, path, rev) {
  const hit = await caches.match(keyFor(path, rev), { cacheName: PRECACHE });
  return hit || fetch(req);                          // still installing, or the cache was cleared
}

async function fromRuntime(req) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}
