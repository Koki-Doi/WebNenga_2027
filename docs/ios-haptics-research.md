# iPhoneのSafariでガチャに同期して振動させるための調査

2026年12月19日（日本時間）時点で、現行Safariの公開機能を使って下記の条件を満たす方法は確認できていません。同日、条件から「スピーカー音なし」を外し、スピーカーの低い音で本体を揺らす方式に切り替えたが、利用者の希望で12月23日にガチャ本編から外した。以後、本編は音を出さない。経緯と実機の結果は「スピーカーを振動子として使う」に記す。

## 成功の条件

年賀状を1回タップし、指を離したまま、Safariのページ内でガチャを再生する。インストール、アプリへの移動、スピーカー音、追加の操作なしで、発走と最後の星に合わせてiPhone本体の振動を感じられること。自動進行時の設計値は開演から17.33秒と22.33秒。開始直後に振動するだけではこの条件を満たさない。

昆陽氏の講義資料『HapticDesign』第1回の24・27ページでは、ハードウェアの特性が知覚に影響することと、波形のピークにパルスを置く方法が示されている。ガチャでは映像の動きが切り替わる瞬間を基準に、18か所に計23打を配置した。発走には強さを1、0.6、0.4と下げる3打を0、98、170ミリ秒の位置に置いた。これらは設計値であり、iPhoneでの体感強度は未測定。

## 何をどこまで確認したか

| 環境 | 観察した結果 | 判断 |
| --- | --- | --- |
| iPhone実機でスイッチをなぞる | 指を動かしている間にリズムを感じた | 端末から触覚が返ることは確認。追加操作が必要 |
| iPhone実機で最初のタップ後にスイッチを自動操作 | 振動を感じなかった | 現行版の本編では自動操作を行わない |
| iPhone実機で無音のHLS動画を6秒間再生 | 動画が進み、配信ログには専用のAHAPへのリクエストが0件。振動なし | このプレイリスト指定では再生されなかった |
| PC版WebKitで検証ページを動かし、APIを模擬 | 操作直後を示す値は0.50秒と2秒で真、6.50秒、17.33秒、22.33秒で偽 | この環境での操作状態を観察。iOSでの有効時間や振動の証明には使えない |
| PC版WebKitでガチャを自動進行し、APIを模擬 | 全23打の要求とSKIP後の進行を確認。AudioContextの生成なし | 検証範囲はWeb側の制御まで |
| PC版WebKitでガチャの3D描画を手動で8fps・10fps相当に進め、APIを模擬 | 1〜10番の色が順に確定し、通常9回と虹1回の計10回の要求を確認。虹は2打。最初のカード操作によるジャイロ許可要求は0回 | フレーム落ちによる取りこぼしの修正を確認。iPhoneの実出力は判定できない |
| PCで触覚トラック入りのMP4を再生 | Windows版Chromeでは24秒再生。Windows版のテスト用WebKitは24秒より大幅に早く終了。AHAP単体はどちらもメディアエラー4 | PCでは振動を判定できない |
| iPhone実機で23打のAHAPを内蔵したMP4を再生 | 配信再開後にページと動画の取得を確認。Safariで24秒間再生できたが、振動を感じなかった | この試作では自動振動を実現できず。本編への組み込みは見送った |
| iPhone実機で触覚ラベル付きのCAFをミュート再生 | Safariで12秒間再生できたが、前後半とも振動を感じなかった | 今回の無音条件で触覚出力を確認できず。本編には組み込まない |
| iPhone実機で開いた選択メニューの選択位置を自動更新 | 指を離した後、メニュー内のチェックが移動したが振動なし | iOSの表示まで更新できた。選択位置の移動だけでは触覚は得られなかった |
| iPhone実機で文字の選択範囲を2通りに変更 | 読み取り専用の欄、通常の本文ともに振動を感じなかった | どちらの方式も本編への組み込みは見送った |
| iPhone実機（Safari 27.2）でスピーカーから200 Hzの短い音を23打鳴らす | 指を離した後も手に響いたが、とても弱い。160〜320 Hzの比較では低いほうが感じやすい | 任意の時刻に鳴らせることを確認。強さが足りず、波形を作り直した |

## スピーカーを振動子として使う

### 本体のモーターを任意の時刻に動かせない理由

WebKitのソース（2026年12月19日時点の main）で、スイッチの触覚が出る条件を確認した。

- [クリックによる切り替え](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/CheckboxInputType.cpp#L163-L172)は、利用者の操作から生じたクリックのときだけ触覚の処理へ進む。[触覚の要求](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/CheckboxSwitch.cpp#L352-L359)は、利用者の操作を処理している最中であることも求める。
- スクリプトからラベルをクリックしても、[元のイベントが利用者の操作でなければスクリプトからの操作として扱われる](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/dom/Element.cpp#L712-L722)。この扱いは[2026年5月の変更](https://github.com/WebKit/WebKit/pull/65327)で入った。
- 利用者の操作という扱いは、タイマーと[描画コールバック](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/dom/ScriptedAnimationController.cpp#L193-L195)へ引き継がれるが、[操作から1秒まで](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/dom/UserGestureIndicator.h#L85)に限られる。
- 指でなぞる経路は操作の確認を行わない。ただし[利用者の操作によるポインター入力](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/CheckboxInputType.cpp#L118-L124)がなければ始まらない。

上の表の実機結果（なぞると振動する、タップから時間が経った自動操作では振動しない）はこの条件と一致する。

### 方式

音声は、最初のタップの中で出力を開けば、指を離した後も任意の時刻に鳴らせる。[スピーカー用の処理](../js/speaker-haptics.js)（12月23日以降はハプティックデザインツールだけが使う）は、場面の打点が描画された時点で、その場面の連打を1本の波形にして鳴らす。

- 資料24ページのとおり、体感は知覚特性と機器の特性の両方で決まる。スピーカーの可動部は振動モーターの錘よりはるかに軽く、本体を揺らす力は小さい。このため振幅は常に最大とし、強さは鳴らす長さで表す。最も弱い星は130ミリ秒、最も強い発走は545ミリ秒。
- 打点ごとに5ミリ秒で立ち上げる。連打では次の打点の10ミリ秒前までに振動を切り、打点を1つずつ際立たせる。最後の打点の後ろに余韻を伸ばす。
- 波の高さと角の立て方は `TONE` で指定する。角を立てると、最大振幅が同じまま基本波が最大1.27倍になる。高調波が増えるため音も大きくなる。
- 伝わる強さは本体の音量で決まり、ページからは変えられない。消音モード中は鳴らない。「視差効果を減らす」が有効な間、SKIP時、ページを離れたときは鳴らさない。

### 実機の結果

| 試験 | 鳴らした波形 | 利用者の報告 |
| --- | --- | --- |
| 12月19日 1回目 | 200 Hzの正弦波。1打42〜80ミリ秒で、立ち上がり直後から減衰 | 手に響いたが、とても弱い |
| 同上、高さの比較 | 160・200・250・320 Hzを16周期ずつ。低い音ほど1打が長い | 低いほうが感じやすい |

1回目の比較は周期の数をそろえたため、低い音ほど長く鳴っていた。高さと長さのどちらが効いたかは切り分けられていない。2回目は長さをそろえ、60〜400 Hzと波の形を比べる。

2回目の比較と、動画に合わせた試験には[ハプティックデザインツール](../tools/haptic-designer/README.md)を使う。「鳴らし方」の「高さを選んで鳴らす」で、60〜400 Hzの9段階を長さをそろえた1打（強さ1、0.38秒）で比べる。波の形を選んだときも1打鳴らす。動画の音に重ねたときに打点の音が紛れるかも、同じ画面で動画を再生して確かめる。

比べる範囲を400 Hzまで広げたのは、長さをそろえると高い音のほうが響く可能性があるため。スピーカーの振動板は、共振より低い音では振れ幅がほぼ一定になるので、本体に返る力は周波数の2乗に比例して増える。皮膚の振動への感度は200〜300 Hz付近で最も高い。iPhoneが低い音を保護のために絞っている場合も、高い音のほうが有利になる。いずれも実機では未確認の仮説で、比べ打ちで確かめる。

2026年12月20日の午前1時17分に、同じWi-Fiの端末がツールを開いた記録がある。このときは画面の動作を記録していなかったので、鳴ったか、どう感じたかは分からない。同日、再生・試し打ち・音声出力の状態・エラーを配信元のPCに表示するようにした。次に実機で開いたときは、その記録で動作を確かめられる。手への響き（よく響く・弱い・感じない）とブザーの音（気にならない・目立つ）も、画面のボタンを押すと、そのときの高さと形を添えてPCに記録する。

## 描画が遅れた場合の同期

以前は発光量が0.5を超えたフレームで色を切り替え、同時に触覚を要求していた。この区間は約88ミリ秒しかなく、10fpsでは7番、8fpsでは4・5番の合図が抜けた。現在はカメラの軌道から各房が発光する時刻を計算し、前回の描画以降に通過した房の色を確定する。125ミリ秒を超えて遅れた打点は送らない。

発走の個別要求では、2打目が設計の98ミリ秒から125ミリ秒に遅れると、3打目を170ミリ秒から175ミリ秒にずらす。2打目が160ミリ秒に遅れたときは省き、3打目を170ミリ秒に残す。50ミリ秒の最小間隔と25ミリ秒の調整幅は演出側の設定であり、iPhoneの性能値ではない。

## 出力先の確認

### ブラウザの機能

- [W3Cの実装調査](https://w3c.github.io/vibration/reports/implementation.html)でSafariは `navigator.vibrate` に未対応。[WebKitのスイッチ処理](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/CheckboxSwitch.cpp)では、クリック時にユーザー操作を確認し、ドラッグ時には実際のポインター入力を追跡する。[変更の経緯](https://github.com/WebKit/WebKit/pull/65327)も参照。
- [Web Hapticsの提案](https://github.com/WICG/web-haptics/blob/main/readme.md)には `navigator.playHaptics` がある。[WebKitでの検討依頼](https://github.com/WebKit/standards-positions/issues/747)は実装を保証しない。[呼び出しごとに操作直後であることを求める変更案](https://github.com/WICG/web-haptics/pull/11)があるため、将来APIが見つかっても演出後半の確認が必要。
- [W3Cの2026年10月の会合](https://www.w3.org/2026/10/29-dap-minutes.html)ではスクロールの停止位置に合わせた触覚も議論された。[開発者向けの試用手順](https://github.com/WICG/web-haptics/blob/main/HOWTO.md)はWindows版Edge向け。11月5日の[提案の更新](https://github.com/WICG/web-haptics/pull/8)で `@haptic` は旧案となり、現案は `event-trigger` と `haptic` プロパティを使う。[イベントの一覧](https://drafts.csswg.org/animation-triggers-1/#event-trigger-source)にアニメーション終了や時間経過はない。クリックから自動的に17秒後の衝撃を予約できるとはいえない。
- [iOSの画面側の実装](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/ios/PageClientImplIOS.mm#L1214-L1221)ではスイッチの操作が `UIImpactFeedbackGenerator` の軽い衝撃に結び付く。[指を離した後に続くスイッチのアニメーション](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/CheckboxSwitch.cpp#L442-L469)は再描画を行い、タイマーから追加の衝撃を要求しない。スライダー、スクロール、選択部品にも、ページから任意の時刻に呼べる振動処理を確認できなかった。
- [Appleのゲームコントローラー向け資料](https://github.com/apple/game-porting-toolkit/blob/main/game-porting-skills/skills/using-game-controller/reference/haptics.md)によると、iOS 27以降では装着型コントローラーの振動を本体で代行できる場合がある。これには実物のコントローラーの接続と既定の出力先の使用が必要。[WebKitの対応判定](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/gamepad/cocoa/GameControllerGamepad.mm)と[出力処理](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/gamepad/cocoa/GameControllerHapticEngines.mm)は左右のグリップとトリガーを対象にしている。iPhone単体で使える経路は確認できなかった。
- [RFC 9993](https://www.rfc-editor.org/rfc/rfc9993.html)は触覚データをRTPで伝送する方式を定める。[WebKitの受信処理](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/mediastream/libwebrtc/LibWebRTCProvider.cpp)は音声と動画を扱っており、触覚の受信と本体への出力処理は確認できない。

### 動画や音声への触覚データの埋め込み

- [Apple TVの予告編の解析例](https://www.mux.com/blog/how-apple-made-the-f1-movie-trailer-literally-shake-things-up)を参考に、HLSの `com.apple.hls.haptics.url` に専用ファイルを指定して上記の実機試験を行った。[ガチャ用AHAP](gacha.ahap)は設計の記録で、本編では読み込まない。
- [ATSC A/380の実装例](https://www.atsc.org/wp-content/uploads/2026/04/A380-2026-04-RP-Haptics.pdf#page=13)ではiOSの出力にCore Hapticsを使う。[Appleの触覚チャンネル識別子](https://developer.apple.com/documentation/coreaudiotypes/kaudiochannellabel_haptic)だけでは、Safariのメディア要素が本体へ送ることは確認できない。[ミュージックの触覚](https://developer.apple.com/documentation/mediaaccessibility/music-haptics)は対象楽曲と対応アプリを前提にしている。

### 2026年12月19日　MP4に直接入れた触覚トラック

[Appleの登録申請](https://github.com/mp4ra/mp4ra.github.io/issues/352)と[MP4RAのコーデック一覧](https://mp4ra.org/registered-types/codecs)に、MP4のサンプル形式として `ahap` がある。申請にはサンプルの構造を示す仕様書がない。試作では[トラック種別](https://mp4ra.org/registered-types/handlers)を `hapt` とし、開始時刻0の1サンプルにAHAP全体をUTF-8で格納した。この格納方法は仮説であり、Appleの再生互換性は未確認。

- [検証ページ](../tests/ios-haptics-media.html)から[24秒のMP4](../tests/ios-haptics.mp4)を1回再生する。映像は単色で、再生位置だけを表示する。音声トラックは含まない。触覚トラックには外部のファイル取得なしで全23打が入っている。AHAP単体の形式確認用に別途読み込む音声要素は再生しない。
- 手元のPCから同じネットワークのiPhoneに試験用の3ファイルを一時配信するには、`node tests/serve-haptics-media.mjs <PCのLAN用IPv4アドレス>` を実行し、表示されたURLをSafariで開く。引数なしではPC内だけで試せる。配信は既定で12時間後またはCtrl+Cで終了する。配信時間は環境変数 `HAPTICS_HOURS` で1〜24時間の範囲で指定できる。同じIPで再開するときは、前のURLのポート番号とパス先頭の英数字をそれぞれ `HAPTICS_PORT`、`HAPTICS_TOKEN` に指定すれば同じQRコードを使える。ローカルのHTTP接続ではWebRTCなど一部の機能を照会できないことがある。
- FFmpegで映像と `ahap` の2トラックを確認した。自動テストはMP4のサンプル表からデータを取り出し、元ファイルとの一致を確認する。ファイルを作り直すときはFFmpegを使って `node tests/build-haptic-mp4.mjs` を実行する。第1引数でFFmpegの実行ファイルも指定できる。
- Windows版のテスト用WebKitでは `canPlayType` が架空の形式 `zz99` にも `probably` を返した。形式を区別できない場合や再生が極端に早く終了した場合は判定を保留する。[AVFoundationのファイル種別](https://developer.apple.com/documentation/avfoundation/avfiletype/ahap)と[Safariのメディア形式の判定](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/graphics/avfoundation/objc/AVAssetMIMETypeCache.mm)は別の処理である。
- iPhone実機の画面で再生位置が24.0 / 24秒に到達し、利用者は指を離した後に振動を感じなかった。以下は同じ画面の「ブラウザの判定を見る」に表示された値。端末の機種とOSバージョンはこの画面からは分からない。

| 確認項目 | 実機の表示 | 分かること |
| --- | --- | --- |
| 映像のみの形式 | 対応見込み | H.264の `avc1.42c01e` に対して `canPlayType` が `probably` を返した |
| 映像とAHAPの形式 | 非対応 | 同じ映像に `ahap` を加えた形式の照会に対して空文字列が返った |
| AHAP単体の読み込み | エラー4 | 別の `audio` 要素で `gacha.ahap` をメディアとして読み込めなかった |
| WebRTCの触覚受信 | 該当なし | `RTCRtpReceiver.getCapabilities('haptics')` で `haptics/hmpg` が見つからなかった |

[形式の照会](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/canPlayType)で分かるのは、ブラウザが指定の形式を再生できると見込んでいるかどうか。[エラー4](https://developer.mozilla.org/en-US/docs/Web/API/MediaError/code)は `MEDIA_ERR_SRC_NOT_SUPPORTED` を示す。今回の単体ファイルは `application/octet-stream` で配信した。この結果からAHAPの破損や本体モーターの故障は判断できない。埋め込みトラックのどの段階で処理が止まったかも未確定。

### 2026年12月19日　CAFの触覚専用チャンネル

[AppleのCAF仕様](https://developer.apple.com/library/archive/documentation/MusicAudio/Reference/CAFSpec/CAF_spec/CAF_spec.html)に従って、左右と [`kAudioChannelLabel_Haptic`](https://developer.apple.com/documentation/coreaudiotypes/kaudiochannellabel_haptic)（ラベル45）の3チャンネルを記述した。これは触覚データの用途を示す識別子で、iPhoneのモーターへの転送は規定されていない。

- [比較試験](../tests/ios-haptics-caf.html)は[生成処理](../tests/haptic-channel.mjs)で端末のメモリー内に12秒のCAFを作る。前半と後半からランダムに選んだ片方の区間だけに、区間の開始から1.5秒、3.0・3.2秒、4.5・4.7・4.9秒に信号を入れる。開始時に1回タップし、以後は画面から指を離す。信号を入れた区間は試験終了後にだけ確認できる。
- 左右のPCMは全サンプル0。3番目だけに175 Hz、80 msの信号を入れた。これらは試験値で、Appleが指定した駆動波形ではない。通常の音声に混合される可能性に備え、メディア要素は再生前からミュートする。ミュート解除、外部再生、再タッチ、画面を離れる操作で中止する。生のCAFを配信せず、試験結果も送信しない。
- 自動テストで、左右の無信号と両パターンの打点を確認。WindowsのChromeとテスト用WebKitではステレオと中央入りの無信号データを含めて3種類ともエラー4。iPhoneのSafariでは利用者が12秒の再生と振動なしを確認した。端末からどちらの区間を選んだか、チャンネルがどこまで保持されたかは収集していない。
- [WebKitのメディア再生処理](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/graphics/avfoundation/objc/MediaPlayerPrivateAVFoundationObjC.mm#L1502-L1516)はミュートをAVPlayerへ渡す。触覚チャンネルが破棄されたのか、ミュートが影響したのかは未確定。Web Audioでも[ファイルの読み込み](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/audio/cocoa/AudioFileReaderCocoa.mm#L781-L827)と[iOSの音声出力設定](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/audio/ios/AudioOutputUnitAdaptorIOS.cpp)にラベル45をモーターへ渡す処理を確認できない。スピーカーから音を出さない条件を維持する。
- 新たにモーターへの転送を裏付ける情報が得られた場合に限り再試験する。PowerShellでの一時配信は `$env:HAPTICS_TRIAL='caf'` を設定して上記のサーバーを起動する。対象はHTMLと生成用モジュールの2ファイル。既定のMP4試験に戻すときは `$env:HAPTICS_TRIAL='mp4'` を指定する。

### 2026年12月19日　iOS標準メニューの表示と触覚

ガチャの打点を、すでに開いているiOSの部品に届ける方法を考えた。[時刻ホイール](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/ios/forms/WKDateTimeInputControl.mm#L340-L367)は編集中の更新処理が空になっている。これに対し、フォーカスのある選択欄は[項目の入れ替えを通知](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/HTMLSelectElement.cpp#L1647-L1673)し、[iOS側で表示中のメニューを更新](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/ios/forms/WKFormSelectPicker.mm#L552-L565)する。

[選択メニュー試験](../tests/ios-haptics-menu.html)では本人が1回タップして開く。2.0、4.0、4.4、6.0、6.4、6.8秒に選択位置を変え、先頭の進捗欄を差し替えた。Windows版WebKitとChromeでは開いている間に6回とも選択位置を更新した。iPhone実機でもチェックの移動が見えたが、振動を感じなかった。開閉時の感触は目的の出力に数えない。再試験の配信指定は `HAPTICS_TRIAL=menu`。

[文字選択試験](../tests/ios-haptics-selection.html)では、前半6秒は読み取り専用の欄で `setSelectionRange` を使い、後半6秒は本文で `Selection.modify` を使った。各区間の1.5、3.0、3.4、5.0秒に選択範囲を更新した。Windows版WebKitとChromeで計8回の変更と再タップによる停止を確認した。iPhone実機では前後半とも振動なし。実機での選択ハンドルの位置は未確認。再試験の配信指定は `HAPTICS_TRIAL=selection`。

### 2026年12月20日　動画の章を自然に通過したときの触覚

本体のモーターだけを使う経路として、再生位置が章の境界を通過した時に、標準プレーヤーが選択変更の触覚を出すか検討した。触覚データは付けず、音声のない24秒の映像にWebVTTで発走と最後の星の章を付けた。標準コントロール付きのインライン動画を1回タップで再生し、シークは行わなかった。

- PCのChromeでは再生開始の操作から17.332秒と22.332秒に、章の切り替わりを示す `cuechange` が届いた。Windows版テスト用WebKitはローカル配信で3章を読み取ったが、24秒の映像が約21ミリ秒で終了し、境界の通過時刻を評価できなかった。
- WebKitは[章をメニュー項目に変換](https://github.com/WebKit/WebKit/blob/e0e2b06b28766a351e310315767c6a96a91b11e8/Source/WebCore/Modules/mediacontrols/MediaControlsHost.cpp#L797-L815)する。[再生時刻の表示更新](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/Modules/modern-media-controls/media/time-control-support.js)と[手動で再生位置を動かす処理](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/Modules/modern-media-controls/media/scrubbing-support.js)は分かれている。自然再生で章を通過した時に本体の触覚を要求する処理は見つからず、iPhone実機での再生試験は見送った。別途開発中のスピーカー方式には変更を加えていない。

この日の全件取得はHTTP 429で未完了。調査スクリプトで同時取得をやめ、取得制限時は配信元ごとに待って1回だけ再試行するようにした。別途、[前回からのWebKitの変更](https://github.com/WebKit/WebKit/compare/7121b50e53bd3492ad7fc2be562ba8d5002cb234...e0e2b06b28766a351e310315767c6a96a91b11e8)をGitのファイル一覧で比較した。監視対象のIDL一覧、該当IDL、CSS定義、標準部品、メディア関連の対象ソースには差分がなかった。iOS 27.2〜27.4 BetaとSafariの直近6件のリリースノートにも新しい本体出力の記載を確認できなかった。

### 2026年12月22日　自動スクロールが停止位置に着いたときの触覚

動画の章の代わりに、ブラウザがスクロールの停止位置を決める仕組みを試した。横幅256ピクセルの欄で `scroll-snap-type: x mandatory` を使い、最初のタップで2番目の項目に移動。17.33秒後に先頭の幅を320ピクセルに広げ、2番目を表示し続けるためにブラウザが位置を補正するか確認した。22.33秒後には528ピクセルの位置へ移動を要求し、3番目の先頭に引き寄せられるか調べた。

- Windows版テスト用WebKitとChromeの両方で、スクロール位置は256、320、576ピクセルの順に変わった。WebKitでは2回とも `scrollend` が届いた。Chromeでは[スナップ先の変更](https://drafts.csswg.org/css-scroll-snap-2/#snap-events)を示す `scrollsnapchange` が3番目への移動時にだけ届いた。どちらも提案中のCSSの `haptic` 指定を認識しなかった。
- WebKitは[レイアウト変更後の位置補正](https://github.com/WebKit/WebKit/blob/532917d576f07aec51b32a80d96e63c2e68eac04/Source/WebCore/platform/ScrollableArea.cpp#L699-L744)をプログラムによるスクロールとして扱う。[iOS側の制御](https://github.com/WebKit/WebKit/blob/532917d576f07aec51b32a80d96e63c2e68eac04/Source/WebKit/UIProcess/RemoteLayerTree/ios/ScrollingTreeScrollingNodeDelegateIOS.mm#L459-L524)では位置と減速率を更新するが、停止時に本体の振動を要求する処理は確認できなかった。実機試験は見送った。

同日、[無音の実機確認ページ](../tests/ios-haptics.html)がモーター非対応時に音声出力を選択する問題を修正した。スピーカーを候補から除外し、モーターの試験ができない場合は開始ボタンを表示しない。PC版WebKitで、この場合の音声出力の初期化要求が1回から0回になったことを確認した。ガチャ本編の既存のスピーカー設定には変更を加えていない。

### 2026年12月23日　ページ内の3Dモデルが実寸を通過するときの触覚

[Appleの実演](https://developer.apple.com/videos/play/wwdc2022/10131/)では、AR Quick Lookでピンチ操作中に倍率が100％を通過すると振動する。[Safari 27のページ内モデル](https://webkit.org/blog/18325/webkit-features-for-safari-27-0/)にも同じ判定があれば、発走と最後の星で `entityTransform` の倍率を1倍の前後に動かすことで、指を離した後も振動を起こせると考えた。

- WebKitの[行列の設定処理](https://github.com/WebKit/WebKit/blob/b8459894ffed275ca86eaf6db13f56ad537972be/Source/WebCore/Modules/model-element/HTMLModelElement.cpp#L1231-L1272)から、[GPUプロセスへの転送](https://github.com/WebKit/WebKit/blob/b8459894ffed275ca86eaf6db13f56ad537972be/Source/WebKit/WebProcess/GPU/graphics/Model/RemoteMeshProxy.cpp#L396-L415)、[描画時の行列の乗算](https://github.com/WebKit/WebKit/blob/b8459894ffed275ca86eaf6db13f56ad537972be/Source/WebKit/GPUProcess/graphics/Model/USDModel.swift#L1076-L1080)までを追った。この経路には実寸通過の判定も本体への触覚要求も見つからず、今回の候補から外した。
- Windows版テスト用WebKit 26.5とChrome 158はどちらも `<model>` を `HTMLUnknownElement` として扱い、倍率を設定する段階まで進めなかった。iPhone実機では未検証。

### 今後の判断基準

- [WebKitのHTMLMediaElement](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/HTMLMediaElement.idl)が公開するトラック一覧は音声・映像・テキストの3種類。[AVFoundationの再生処理](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/graphics/avfoundation/objc/MediaPlayerPrivateAVFoundationObjC.mm)と[Media Sourceの解析処理](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/graphics/avfoundation/objc/SourceBufferParserAVFObjC.mm)にも、触覚トラックを選択して本体へ出力する処理を確認できなかった。[AppleのtactileMinimal](https://developer.apple.com/documentation/avfoundation/avmediacharacteristic/tactileminimal)は触覚コンテンツの識別に使う。
- 次に同じ形式を試す条件は、Appleの多重化仕様、Safariでの再生に成功したファイル、またはWebKit側の対応が見つかること。試験に成功したら触覚トラックを除いた同一映像との比較、途中停止、セリフの早送りによる時刻のずれを調べる。

### 先行研究で振動を出した方法

- [Hirstらのブラウザ実験（2026年）](https://link.springer.com/article/10.3758/s13428-026-02995-1)はAndroid版Chromeに限定。Webでの要求時刻と機器の物理的な応答を区別して計測した。
- [iPhoneを用いた遠隔実験（2〜3ページ）](https://arxiv.org/pdf/2303.01308#page=2)は被験者に実験アプリのインストールを求め、Core Hapticsで出力した。[VibEdの構成図](https://www.ida.liu.se/~matar63/Nordvall138.pdf#page=4)でもiPhone側のアプリがパターンを受け取る。
- [TouchStarの触覚配信SDK](https://touch-star.com/)はURLやQRコードを入口にできるが、SDKの導入先はiPhoneアプリ。[VibeShare](https://www.jstage.jst.go.jp/article/wiieej/20.03/0/20.03_17/_article/-char/ja)は外付けデバイスに出力する。

## 再試験の流れ

1. リポジトリのルートで以下を実行する。上段はNode.js 24で公開情報を取得し、下段はローカルでの自動テストを行う。

   ```sh
   node tests/check-safari-haptics.mjs
   node --test tests/*.test.mjs
   ```

2. 最終調査ではWebKitのIDL一覧2,061件から関連48件を抽出した。旧パス2件を除く46件、CSS名648件、アットルール27件、標準部品とスクロールの8件およびスイッチの発火元、メディアと音声関連の12件、MDNの2項目、[Safari 27.4 Beta](https://developer.apple.com/documentation/safari-release-notes/safari-27_4-release-notes)を含む直近6件のリリースノートを調べた。新しい本体向け候補は0件。この調査は名称と公開情報に依存し、未公開機能や全経路を網羅しない。通信エラー時は調査未完了として扱う。
3. 新しい実装が出たら、iPhone本体に出力できるか、追加の操作が必要かを一次資料で確認する。試験時はHTTPSで[確認ページ](../tests/ios-haptics.html)を開く。APIがない場合は自動試験を開始しない。旧版でタップ直後だけが対象の場合は0.50秒の試験だけを行う。
4. 23秒の試験ではボタンを1回押して手を離す。試験中の再タップ、画面の非表示、動きの軽減設定の変更で中止する。表には要求時刻と[一時的な操作状態](https://developer.mozilla.org/en-US/docs/Web/API/UserActivation/isActive)が残る。呼び出しが成功しても、実際に振動したかは別に記録する。
5. 実機で後半の振動を確認できたら、本編でも発走の3打と星の打点を確かめ、同じ演出で出力を止めた対照試験と比較する。SKIP、非表示、再生終了後に古い打点が残らないことも確認する。
