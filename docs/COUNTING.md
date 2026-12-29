# Counting lessons

How often is each lesson started and finished? The site adds that up, without knowing who anybody is. After each part
it also asks three questions that can be skipped.

## What is counted

| When | The line that is sent |
|---|---|
| Run is pressed in a lesson for the first time | `lesson 7 started` |
| The lesson is finished | `lesson 7 finished` |
| It is finished after "Show me the answer" was used in it | `lesson 7 finished with the answer shown` |
| Send is pressed after a part | `part 2 coded=never again=some how=right`, without the questions left empty |

`src/count/lines.ts` holds every line there is. The site writes them and the counter reads them with the same strict
reader. Each line goes out once from each browser. A lesson finished one way is never also counted the other way.

**Not counted:** a lesson finished before the counting began, a skipped lesson, previews, localhost, the old github.io
copy, a browser run by a program (our own tests), a tab that has shown booth mode, a browser that asks not to be
tracked (Global Privacy Control or Do Not Track), one with "Don't count my lessons" ticked, and one that cannot save
anything. Clearing everything makes a browser forget what it sent, so its lessons can count again.

## When sending fails

The lesson never waits for it. The site first asks the counter if it is there. If not, nothing was counted, and the
line gets one more try, five minutes later or on the next visit. With no connection at all it waits until there is one.
Once a line is on its way it is never sent again, even if no reply comes back, so a count can go missing now and then
but is never doubled. `src/count/count.ts` does this.

## The counter

`counter/` is a Cloudflare Worker of its own. It shares nothing with the online match server except a helper that
shortens an internet address, and the free plan's daily limit.

- One Durable Object keeps the totals: a day (UTC), a line and a number. It does one thing at a time, so two finishes at
  the same moment both count.
- It takes lines only from the live site's address, and nothing longer than 64 letters.
- One place can send the same line 90 times an hour and 900 lines in all, which leaves room for a few classes at once.
  The internet address is held in memory for up to an hour for this. It is never saved, and logs are off.
- A program that lies about where it comes from could still add false counts slowly. Do not treat the totals as proof.

## My numbers

`https://nebula-counts.nebula-academy.workers.dev/numbers` shows lessons, weeks and answers, and has the CSV file. The
browser asks for a name and a password. The name can be anything. The password is the key. Say "lessons finished" and
"answers sent" when you share a number. They are not people: one person can use two browsers.

## Turning it on

Do this before the site is published, so that no lesson is missed.

1. In a password manager, make a new password of 30 letters and numbers and save it as "Nebula numbers". Do not put it
   in a file, a message or a chat.
2. In a terminal:

       cd counter
       npm install
       npx wrangler login
       npx wrangler deploy
       npx wrangler secret put NUMBERS_KEY

   The deploy must print `https://nebula-counts.nebula-academy.workers.dev`. If it prints another address, put that one
   in `src/count/server.json` and in `vercel.json`. The last command asks for the key: paste it there. It does not show.
3. Open the address of My numbers and sign in. Every number is 0.
4. After the site is published, tick "Don't count my lessons" in the settings of each browser you use yourself.

**A new key:** run the last command again. **Turning it off:** empty the address in `src/count/server.json`, take it out
of `vercel.json`, and change the Privacy page. Deleting the Worker in the Cloudflare dashboard also deletes the totals,
so download the CSV file first.

**Moving a lesson:** the totals go by the lesson's number. If a lesson is added in the middle or two change places,
download the CSV file first, because older totals keep their old numbers.

## Trying it on one computer

Run `npm install` in `counter/` once, then `npm run test:count`.
