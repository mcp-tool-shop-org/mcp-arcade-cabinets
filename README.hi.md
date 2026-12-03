<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.md">English</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/mcp-tool-shop-org/brand/main/logos/mcp-arcade-cabinets/readme.png" alt="mcp-arcade-cabinets" width="560" />
</p>

<p align="center">
  <a href="https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/actions/workflows/ci.yml"><img src="https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/blob/main/LICENSE"><img src="https://img.shields.io/github/license/mcp-tool-shop-org/mcp-arcade-cabinets?style=flat" alt="License: MIT" /></a>
  <a href="https://www.npmjs.com/package/@mcptoolshop/ghost-on-the-menu"><img src="https://img.shields.io/npm/v/@mcptoolshop/ghost-on-the-menu?style=flat&label=ghost-on-the-menu" alt="npm: @mcptoolshop/ghost-on-the-menu" /></a>
  <a href="https://www.npmjs.com/package/@mcptoolshop/vibe-typer"><img src="https://img.shields.io/npm/v/@mcptoolshop/vibe-typer?style=flat&label=vibe-typer" alt="npm: @mcptoolshop/vibe-typer" /></a>
  <a href="https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/"><img src="https://img.shields.io/badge/Play-in_the_browser-blue?style=flat" alt="Play in the browser" /></a>
</p>

<p align="center">
  <strong>Arcade games made from what MCP servers said on the wire.</strong>
</p>

**mcp-arcade-cabinets** यह आर्केड है। प्रत्येक कैबिनेट एक छोटा गेम है जो एक ही चेसिस पर बनाया गया है: यह **टेप** पढ़ता है, वे रिकॉर्डिंग जो [mcp-arcade](https://github.com/mcp-tool-shop-org/mcp-arcade) एक एमसीपी सर्वर और एक एजेंट के बीच की लड़ाई का रिकॉर्ड रखता है, और उन्हें एक ऐसी चीज़ में बदल देता है जिसे आप खेल सकते हैं। एक कैबिनेट कभी भी सर्वर से बात नहीं करता है, कभी भी कोई रसीद लोड नहीं करता है, और कभी भी ऐसा स्कोर नहीं रखता है जिसे उपकरण देख सके। आप हमेशा मॉडल होते हैं; गेम इस बात में भिन्न होते हैं कि रिग आपसे क्या करने के लिए कहता है।

[ब्राउज़र में खेलें](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/) · [हैंडबुक](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/)

## कैबिनेट

| कैबिनेट                                                    | यह क्या है                                                                                                                                                                                                                                                                            | स्थिति                                                                                                                                                                                                                                               |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **[मेन्यू में भूत](packages/ghost-on-the-menu/README.md)** | एक छोटा रेट्रो शूटर। रिग आपको संकेत देता है; वे संकेत जो एजेंट को नहीं देने चाहिए थे, वे ईमानदार संकेतों के बीच छिपे हुए हैं और हिट पर प्रकट होते हैं। बॉस प्रयोग हैं, और एक स्थानीय मॉडल उनमें बैठ सकता है।                                                                          | जारी किया गया, `v0.14.0`। [खेलें](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#ghost) · `npx @mcptoolshop/ghost-on-the-menu` · [डॉकर](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pkgs/container/mcp-arcade-cabinets)  |
| **[वाइब टाइपर](packages/vibe-typer/README.md)**            | एक टाइपिंग आर्केड गेम। आप एक मेहनती, चापलूस कोडिंग एजेंट हैं; आपका उपयोगकर्ता एक वाइब कोडर है जिसके अनुरोध बेतुके हैं। कोड टाइप करें, देखें कि चीज़ कैसे बनती है, और मूल्यांकन ऊपर की ओर बढ़ता है। स्तर, अंतहीन, कठिन।                                                                | जारी किया गया, `v0.14.0`। [खेलें](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#vibe) · `npx @mcptoolshop/vibe-typer` · [डिजाइन और लॉक](docs/vibe-typer.dispatch.md)                                                                 |
| **COMPACT!**                                               | एक लाइव फास्फोरस संदर्भ-विंडो एक्शन-पज़लर। सियान सिग्नल रूफ के नीचे बड़े आकार के शोर स्लैब को कैप करें, प्राइम किए गए कक्षों को सारांश शॉकवेव में ढहाने के लिए कॉम्पैक्ट दबाएं, तीन फर्श एंकरों की रक्षा करें, और तीन-शब्दों वाले रिप्ले कोड का आदान-प्रदान करें। मैदान पर शून्य अंक। | पेजेस पर जारी किया गया, `v0.14.0`। [खेलें](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#compact) · [हैंडबुक](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/compact/) · [डिजाइन और लॉक](docs/compact.dispatch.md) |
| **House Call**                                             | एक टर्न-आधारित कैलिब्रेशन गेम: एक संकेत और एक आत्मविश्वास बताएं, फिर टेप बताता है कि क्या हुआ।                                                                                                                                                                                        | जब तक कि ऐसा डिज़ाइन न हो जो खेल सके, तब तक रोक दिया गया। `tape-core` अपने स्कोरिंग नियमों को बनाए रखता है।                                                                                                                                          |

अधिक कैबिनेट यहां आएंगे। प्रत्येक का अपना पैकेज, हैंडबुक में अपना पृष्ठ और इस तालिका में अपनी पंक्ति होगी।

## प्रत्येक कैबिनेट में क्या समान है

- **टेप अंदर, कुछ भी बाहर नहीं।** `packages/tape-core` `mcp-arcade.tape/v1` लोड करता है, किसी भी चीज़ को अस्वीकार करता है जिसमें स्कोर या निर्णय होता है, और गेम हेडर शब्द, वायर पंक्तियाँ और प्रति परमाणु एक बंद तथ्य देता है। बीस रिकॉर्डिंग `fixtures/tapes/` में जारी की जाती हैं।
- **एक सिर रहित सिम और एक पतला खोल।** प्रत्येक गेम एक शुद्ध, सीडेड सिमुलेशन है जिसमें एक स्क्रिप्टेड प्ले-थ्रू और एक निष्पक्षता बैंड होता है जो निर्माण को विफल कर देता है। `apps/cabinets` ब्राउज़र शेल है जो उन्हें माउंट करता है और यह वह है जो पेजेस `/play/` पर परोसता है।
- **डेटा लीवर, कोड नहीं।** तरंगें, आवाजें, कठिनाई, पंक्तियाँ: प्रत्येक पैकेज के `patterns/` के तहत JSON, लोड पर मान्य, ताकि गेम को पुनर्निर्माण के बिना ट्यून किया जा सके।
- **एक मॉडल के लिए एक सीट, एक गेट के पीछे।** एक स्थानीय या क्लाउड मॉडल एक कैबिनेट में बैठ सकता है (भूत में एक बॉस, वाइब टाइपर के अंतहीन मोड में उपयोगकर्ता)। यह केवल एक बंद सेट से एक लीवर भरता है, इसकी लिखी प्रत्येक पंक्ति एक शब्द गेट से गुजरती है, और मैदान पर कुछ भी इसका नाम नहीं बताता है। एक कैबिनेट stdio पर एक एमसीपी सर्वर के रूप में भी चल सकता है, इसलिए एक एजेंट वह हो सकता है जो खेल रहा है।
- **एक आवाज।** एक होस्ट-साइड वर्कर (`voice/`) उन पंक्तियों को बोलता है जिन्हें एक गेट ने स्वीकार किया है, [fx-dub](https://github.com/mcp-tool-shop-org/fx-dub) द्वारा खेलने से पहले उन पर रसीद लगाई जाती है।

पूरा विवरण हैंडबुक के [आर्किटेक्चर](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/architecture/) और [सुरक्षा](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/security/) पृष्ठों में है।

## लेआउट

```
packages/tape-core          the tape loader, schema and calibration math
packages/ghost-on-the-menu  the shooter: sim, patterns, bots, render
packages/vibe-typer         the typing game: sim, levers, corpus, bots
packages/compact            the context-window action-puzzler: zero-float sim, levers, four bots
packages/house-call         parked
packages/cabinet-server     both cabinets as stdio MCP servers; the say gate and the code gate; personas
packages/launcher           @mcptoolshop/ghost-on-the-menu: npx serves Ghost; --mcp is its server
packages/launcher-vibe-typer  @mcptoolshop/vibe-typer: npx serves Vibe Typer; --mcp is its server
apps/cabinets               the browser shell, served by Pages at /play/
fixtures/tapes              twenty recordings, tape JSON only
docs/                       one dispatch (research + lock) and one review per slice
site/                       the landing page and the Starlight handbook
voice/                      the Kokoro voice worker and its compose file
catalog/                    the Docker MCP Catalog entry
```

## खेलें

ब्राउज़र में: [`/play/`](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/)। पृष्ठ तीन जारी किए गए कैबिनेटों के बीच एक स्विच पर खुलता है और याद रखता है कि आपने पिछली बार कौन सा गेम खेला था। प्रकाशित पृष्ठ में कोई डेमॉन नहीं है, इसलिए मॉडल और आवाज सीटें वहां अनुपस्थित हैं।

स्थानीय रूप से, सीटों के साथ, कुछ भी क्लोन करने की आवश्यकता नहीं है:

```bash
npx @mcptoolshop/ghost-on-the-menu
```

```bash
npx @mcptoolshop/vibe-typer
```

प्रत्येक npm-लॉन्च किए गए कैबिनेट का अपना पैकेज होता है। प्रत्येक कमांड अपने गेम को `127.0.0.1` पर परोसता है और उसे खोलता है, और प्रत्येक का `--mcp` उस कैबिनेट को stdio पर एक एमसीपी सर्वर के रूप में चलाता है: भूत के छह उपकरण बॉस की सीट पर एक मॉडल रखते हैं; वाइब टाइपर के चार (`view`, `product`, `ask`, `react`) किसी भी एमसीपी क्लाइंट को अंतहीन रन के लिए उपयोगकर्ता की कुर्सी पर रखते हैं। नोड 22 या नया। ये दो पैकेज ही npm पर हैं; यहां प्रत्येक अन्य पैकेज निजी है, और सभी तीन कैबिनेटों (मेन्यू में भूत, वाइब टाइपर और कॉम्पैक्ट!) के बीच स्विच केवल पेजेस बिल्ड है।

आर्केड पर काम करने के लिए, इसे क्लोन करें। आपको नोड 22 और pnpm 11 की आवश्यकता है:

```bash
git clone https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets.git
cd mcp-arcade-cabinets
pnpm install
pnpm -F @mcp-arcade-cabinets/cabinets dev
```

`pnpm verify` गेट है: लिंट, प्रकार, परीक्षण, निर्माण और प्रत्येक कैबिनेट का स्क्रिप्टेड प्ले-थ्रू। मॉडल सीट के लिए, उसी मशीन पर एक ओलामा डेमॉन चलाएं; आवाज के लिए, [`voice/`](voice/) और `pnpm voice` देखें।

अपने स्वयं के सर्वर को चलाने के लिए, mcp-arcade के साथ एक लड़ाई रिकॉर्ड करें, फिर `mcp-arcade tape receipt.json -o your.tape.json` और इसे फिक्स्चर के बगल में छोड़ दें। कंटेनर उसी तरह टेपों की केवल-पढ़ने योग्य मात्रा लेता है।

## एक कैबिनेट जोड़ना

एक नया गेम `docs/` में एक प्रेषण के रूप में शुरू होता है: अनुसंधान आधार, वह लॉक जिसे यह विरासत में प्राप्त करता है और बढ़ाता है, इसके डेटा लीवर और इसके स्लाइस। फिर एक पैकेज जो ऊपर दिए गए आकार का पालन करता है, `apps/cabinets` में एक माउंट, यहां तालिका में एक पंक्ति और हैंडबुक में एक पृष्ठ। संस्करण `0.x` तब तक रहता है जब तक कि निर्देशक अन्यथा न कहें, और कोई भी तीसरा पैकेज npm पर समान शब्द के बिना नहीं जाता है।

## विश्वास और खतरे का मॉडल

- **स्पर्श किया गया डेटा:** `fixtures/tapes/` के तहत बंडल किए गए `mcp-arcade.tape/v1` रिकॉर्डिंग (साथ ही `CABINET_TAPES_USER` माउंट होने पर वैकल्पिक केवल-पढ़ने योग्य ऑपरेटर टेप) और प्रत्येक कैबिनेट का स्थिर पैटर्न JSON `packages/ghost-on-the-menu/patterns/`, `packages/vibe-typer/patterns/` और `packages/compact/patterns/` के तहत। `tape-core` किसी भी ऐसे टेप को अस्वीकार करता है जिसमें स्कोर, निर्णय, ऑपरेटर कॉल या एनआरपी हो।
- **स्पर्श नहीं किया गया डेटा:** कोई रसीदें नहीं, कोई प्रमाण नहीं, कोई उपकरण कोड नहीं, कोई लाइव एमसीपी सर्वर कनेक्शन नहीं, ब्राउज़र शेल से कोई फ़ाइल सिस्टम लेखन नहीं, और कोई टेलीमेट्री या संग्रहीत रहस्य नहीं।
- **आवश्यक अनुमतियाँ:** `/play/` के लिए एक मानक ब्राउज़र से परे कोई नहीं। स्थानीय CLI प्ले-थ्रू (`scripts/play.mjs`), npm लॉन्चर (`127.0.0.1` लूपबैक), stdio एमसीपी सर्वर (`--mcp`), और वैकल्पिक होस्ट वॉइस वर्कर (`voice/worker.py`, लूपबैक `127.0.0.1`) मानक उपयोगकर्ता अनुमतियों के साथ चलते हैं; पूर्ण खतरे के मॉडल और भेद्यता रिपोर्टिंग के लिए [SECURITY.md](SECURITY.md) देखें।

## अधिक

क्या जारी किया गया है, और कब, यह [चेंजलॉग](CHANGELOG.md) में है। गेम क्या छूते हैं, यह [SECURITY.md](SECURITY.md) में है।

MIT। [MCP Tool Shop](https://mcp-tool-shop.github.io/) द्वारा निर्मित।
