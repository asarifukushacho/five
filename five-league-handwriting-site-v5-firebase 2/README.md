# Five League Handwriting Site v5 Firebase

別端末・スマホからリアルタイム参加できる版です。

## 起動

```bash
npm install
cp .env.example .env
npm run dev
```

`.env` に Firebase の Web App 設定値を入れてください。

## URL

司会者画面:

```text
http://localhost:5173/?room=demo
```

一斉公開画面:

```text
http://localhost:5173/?role=public&room=demo
```

参加者1:

```text
http://localhost:5173/?role=player&player=1&room=demo
```

スマホから見る場合は、Macとスマホを同じWi-Fiに接続し、ターミナルに表示される Network URL を使ってください。

例:

```text
http://192.168.1.23:5173/?role=player&player=1&room=demo
```

## Firestore

コレクション:

```text
rooms
```

ドキュメント:

```text
rooms/{roomId}
```

## 注意

この版では手書き回答を Firestore ドキュメント内に Data URL として保存しています。
本格運用で大人数・長時間使う場合は Firebase Storage に画像を置く構成がおすすめです。
