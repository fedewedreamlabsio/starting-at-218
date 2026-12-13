# Intro Scout

Download [the collection](https://github.com/fedewedreamlabsio/starting-at-218/archive/refs/heads/main.zip), extract it and open this folder’s `index.html`. No install or server. The first five cards are fictional.

1. Choose one detail that interests you. Write a question. If it would fit the next card too, try again.
2. Keep the card or skip it. Undo reverses your last decision. Download notes before closing the tab.
3. Clear the examples, enter a topic and choose **Open search on X**. This sends your topic to X, which may ask you to sign in.
4. Paste one line per person, with a vertical bar between fields. The post link is optional. Do not include a bar inside the text.

```text
@sample_one | I’m building a way for freelancers to find clients.
@sample_two | Indie founders in Madrid, let’s connect.
```

The optional filter uses the builder and invitation patterns from my original scout. It can miss relevant posts. Duplicate handles are ignored even if the earlier card was skipped. The tool keeps the first result for each handle until you clear the queue.

This is the manual browser edition. I left out the paid API worker. Nothing is posted, followed or sent on your behalf. Your notes stay in memory unless you download a text file. Treat that file as private.

## Check the filter

With Node installed, run `node 01-intro-scout/test.cjs` from the repository root. Tests use fictional text and make no network calls.
