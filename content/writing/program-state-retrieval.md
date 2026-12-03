---
title: "Program-State Retrieval: documents belong in the program, not the model context"
description: "Why the harness around a search agent matters more than how carefully it retrieves. Keep the documents outside the model, and the agent can search as wide and as often as it likes while the model only ever sees a small context."
date: "2026-12-03"
tags: ["Agentic search", "Context engineering", "Harness design", "Research"]
status: published
order: 12
toc: false
dek: false
---

So you want your search agent to answer harder questions. Ask around and you’ll get a familiar list. Rewrite the query! Add a reranker! Go hybrid! Tune your chunk size! And whatever you do, keep top-k small, or the context window explodes.

None of that is bad advice. But all of it rests on one assumption: every document the agent retrieves has to go into the model’s prompt. Drop that assumption and most of the list goes away.

That’s the whole idea of a paper we just finished, and it fits in one meme:

![The IQ bell-curve meme. On the left tail, a simple character says "just do wide searches lol". In the middle, a crying character with glasses shouts that you can’t just do wide searches: you need query decomposition, a reranker, context summarisation, stale-result masking and top-k of 5, or you’ll get context rot. On the right tail, a calm hooded character says "just do wide searches".](./media/bell-curve.png "The guy on the right says the same thing as the guy on the left. He just has a harness and 830 questions of evidence.")

To be fair to the guy in the middle, everything on his list is real, published work: [HyDE](https://arxiv.org/abs/2212.10496) for rewriting queries, [ReSum](https://arxiv.org/abs/2509.13313) for summarising history, [masking stale tool results](https://arxiv.org/abs/2606.00408), all of it driven by [context rot](https://www.trychroma.com/research/context-rot). It all works. It just works *inside* the assumption.

The rest of this post is about why the guy on the right is right, and what you have to build before you’re allowed to agree with him.

## A library with a very eager assistant

Picture yourself answering a hard question in a library. Every time you pull a book off the shelf, an eager assistant photocopies the whole thing and staples it into your notebook. After a few books your notebook is a brick, and you can’t find anything in it. So you adapt. You pull fewer books, and you ask for just the first page of each.

That’s how most search agents are built. The notebook is the model’s prompt, and every search result is stapled onto it. Worse, the model rereads the entire notebook every time it thinks.

A sensible person would do something else. Leave the books on a trolley next to the desk, flip to the page that matters, and copy down one sentence. Pulling another book off the shelf costs you almost nothing, because it sits on the trolley until you open it.

**That trolley is the entire paper.** The rest is evidence.

## Why everyone keeps top-k small

Let’s put numbers on the notebook. [BrowseComp-Plus](https://arxiv.org/abs/2508.06600) is our testbed: 830 hard questions from [BrowseComp](https://arxiv.org/abs/2504.12516) over a fixed corpus of about 100k web pages, with labels for which documents hold the answer. The search agent that ships with it gets five results per search, each cut to its first 512 tokens. That’s 2,560 tokens stapled on per search. It averages about 21 searches per question, so its median final prompt is 63.5k tokens. Fine so far.

Now try it the way the guy on the right wants: whole documents, wide searches. When our agent did that, it ended up holding a median of **638k tokens** of documents per question. GPT-5 takes at most 272k tokens of input. That doesn’t go in the notebook. It isn’t even close.

And even when it fits, a fat prompt isn’t free. Models read worse as prompts grow, even when the answer is sitting right there. Chroma calls this [context rot](https://www.trychroma.com/research/context-rot), and it’s the long-running version of [lost in the middle](https://arxiv.org/abs/2307.03172). On the questions where the reference agent had already found every piece of evidence, it still got only 83% right, and on its longest prompts that fell to 29%.

So in the standard harness, top-k isn’t really a retrieval decision. **It’s a context budget wearing a retrieval hat.** That’s why the guy in the middle is sweating.

## Put the documents on the trolley

Here’s the harness. The agent works inside a Python REPL, the one from [recursive language models](https://arxiv.org/abs/2512.24601) (RLMs) by Alex Zhang, Tim Kraska and Omar Khattab. If you haven’t read [Alex’s original blog post](https://alexzhang13.github.io/blog/2025/rlm/), go do that. An RLM never puts its long input in the prompt. The input is a variable in a REPL, the model pokes at it with code, and it only sees what its code prints.

That REPL isn’t our idea, and neither is [code as the agent’s action space](https://arxiv.org/abs/2402.01030) or [keeping tool results in the execution environment](https://www.anthropic.com/engineering/code-execution-with-mcp). What we changed is where a search sends its results. An RLM given a search tool still prints its snippets into the prompt. We point the same trick at retrieval instead.

![Diagram with three cards. The reference agent puts five snippets into the prompt on every search, about 2,560 tokens. The snippet REPL agent also prints five snippets, about 2,300 tokens, and passes fetched documents to a sub-model. Our document REPL agent keeps up to 50 whole documents per search in program state and adds only a one-line summary, about 25 tokens, plus whatever its code prints.](./media/fig-psr-one-search.svg "Same model, same retriever. The only thing that changes is where the results go.")

Each search returns the full text of the top *k* documents, merges them into a dictionary called `DOCS` that lives across turns, and prints one line. The model then reads by writing code, and only what that code prints ever reaches its prompt:

```python
search("harbour town founded by Phoenician traders", k=30)
# [search 3/10] k=30 -> 30 hits, 12 new documents (DOCS holds 85)

grep_docs(r"founded in \d+ BC")      # regex over everything on the trolley
print(DOCS["doc_4812"][2000:3500])   # read the one page that matters
```

(The query is made up. That’s the shape of what the agent writes, though.)

Two things fall out of this:

1. **The context the model sees no longer grows with what it retrieves.** Across all 830 questions the median prompt was 22k tokens, and the biggest was 106k, comfortably under the 272k limit.
2. **Something you choose limits retrieval, not the context window.** We cap the number of searches per question (10, or 20 in the tuned setting) and let the agent fetch as much as it wants per search.

Same model, same retriever, same questions. The only thing we changed is the harness around the model.

## Spray and pray

Once retrieving stops costing context, the best strategy changes completely. We let the model pick *k* anywhere from 1 to 50, and nobody told it to go wide. It went wide anyway: it asked for 30 documents on most searches and maxed out at 50 on 14 to 22% of them.

![Pixel-art meme. A character in sunglasses holds a hose labelled search(q, k=50), spraying dozens of documents through the air into a big box labelled program state, DOCS, about 640k tokens held. Below the box, an arrow labelled grep_docs leads to a small prompt box of about 20k tokens. Big letters read SPRAY under the documents and AND PRAY under the prompt.](./media/fig-psr-spray-and-pray.svg "Spray: up to 50 whole documents a search. Pray: a regex over everything you’re holding.")

“Spray and pray” is usually an insult. Here it works, because the praying isn’t luck. The agent greps across every document it holds, slices out the one that matches and prints a few hundred characters. Wide searches find evidence that narrow ones miss, and code keeps the prompt short enough to read well. (Literal matching is underrated here. [Sen et al.](https://arxiv.org/abs/2605.15184) found it often beats vector retrieval for agents.)

My favourite detail is that the REPL is what made the model spray. In one ablation we kept the exact same document store but had the model read it through read and grep tools instead of code. Left to choose, GPT-5 kept its searches narrow: it held a median of 41 documents against 105 for the REPL version, and answered 74.7% instead of 83.3%. Forced to take 25 documents per search, it climbed to 78.7%. That gap isn’t statistically significant on 150 questions, so take it as a strong hint rather than a law. Same model, same store, different behaviour, just because of the interface.

## Does it actually work?

We compared it with the benchmark’s own agent and with the in-prompt fixes you’d try first: a whole-document tool, trimming or summarising the history, the same search cap, and wider searches. Same 150 questions, all with GPT-5:

![Bar chart over 150 BrowseComp-Plus questions. Ours, capped at 10 searches, answers 83.3% with 185k tokens per question. The reference agent answers 69.3% with 895k tokens, with summarised history 71.3% and 662k, with a document tool 78.7% and 705k, with a document tool and a cap of 10 70.0% and 264k. The snippet REPL agent answers 78.0% with 172k tokens, and Fetch-then-Explore 78.0% with 649k.](./media/fig-psr-accuracy-tokens.svg "More questions answered, with about a fifth of the reference agent’s tokens.")

The best in-prompt fix, the whole-document tool, gets to 78.7%. That’s 4.7 points behind us, which isn’t significant on 150 questions, so I won’t pretend it is. The token bill is where the difference shows: 185k tokens per question against 705k.

The real test is the 680 questions we never looked at while building the agent:

```stats
86.6% | ours, on 680 held-out questions
78.4% | Fetch-then-Explore, with about 4× our tokens
77.5% | the benchmark’s agent with a whole-document tool
```

[Fetch-then-Explore](https://arxiv.org/abs/2608.02097) is the interesting comparison, because it also keeps fetched pages out of the prompt, in a workspace. But it still pulls five results per search and reads them through tools. It found less of the evidence and spent 772k tokens per question to our 197k. The gap to both baselines holds even if you flip 37 of the judge’s verdicts against us. It also leads on [FRAMES](https://arxiv.org/abs/2409.12941), a multi-hop Wikipedia benchmark: 80.7% against 76.3% for the snippet REPL agent.

## On the public leaderboard

We also entered a version of the agent on the public [BrowseComp-Plus leaderboard](https://huggingface.co/spaces/Tevatron/BrowseComp-Plus). It runs in a patched RLM REPL where the agent decides how wide each search goes, with GPT-5 and the [Reason-ModernColBERT](https://huggingface.co/lightonai/Reason-ModernColBERT) retriever. Here’s every entry above 85% accuracy:

![Scatter chart of the eight BrowseComp-Plus leaderboard entries above 85% accuracy, with searches per question on a log scale and accuracy. neuland.ai sits furthest left at 8.1 searches and 87.1% accuracy. LightOn's entry with the same model and retriever sits at 13.3 searches and 87.6%. The entries with higher accuracy use more searches, up to AI21's eight-agent system at 209 searches and 95.2%.](./media/fig-browsecomp-accuracy.svg "Public BrowseComp-Plus leaderboard, November 2026. The dashed line joins two entries with the same model and retriever.")

Ours makes the fewest searches of any entry above 85%: 8.1 per question. The entries above it spend more to get there, all the way up to AI21’s, which coordinates eight agents and makes over 200 searches per question.

The fairest comparison is LightOn’s entry, because it uses the same model and the same retriever, so the agent is the only thing that differs. It gets 87.6% with 13.3 searches per question. Ours reaches the same accuracy with **39% fewer searches**. It also has the lowest calibration error on the whole leaderboard (2.26%), so when it says it’s sure, it usually is.

## Where the gain comes from

If the trolley is the trick, you should be able to break it by taking it away piece by piece. So we did.

![Dot chart of accuracy at 5 results per search and at a wide setting. The reference agent with a document tool goes from 70.0% to 75.3%, but its median prompt grows from 35.7k to 127.9k tokens. The snippet REPL agent drops from 78.0% to 74.7%. Ours goes from 70.0% to 83.3% while its prompt stays around 20k tokens.](./media/fig-psr-search-wide.svg "Searching wide only pays off when the extra text stays out of the prompt.")

- **Take away the width, and the gain disappears.** Hold our agent to five documents per search and it finds less (gold recall drops from 0.78 to 0.62) and answers 70%, the reference agent’s level. It still reads what it finds just fine.
- **Width in the prompt doesn’t pay the same.** Give the reference agent 25 snippets per search and it gains about five points, but its median prompt balloons to 128k tokens. The snippet REPL agent finds more and answers no more.
- **The trolley doesn’t make the model smarter. It makes width affordable.** At five documents per search, putting them in the prompt instead of on the trolley makes no difference to accuracy (71.3% against 70.0%). But the median prompt grows from 21k to 79k tokens, and on 10 questions it blows past the input limit. At the width our agent actually uses, it wouldn’t fit at all.

So it goes like this: wide searches find the evidence, and keeping documents outside the model is what lets you afford wide searches.

## When spraying doesn’t work

You can’t spray at a target your retriever never hits.

- **Weak retrieval.** With BM25 instead of a dense retriever, our agent falls behind the snippet REPL agent (60.0% against 67.5%). It often used all 30 turns, or never answered. On [OBLIQ-Bench](https://arxiv.org/abs/2605.06235), the searches returned only 14 to 32% of the gold documents, and no amount of width recovers what the ranking never surfaces.
- **Smaller models.** It runs end to end with the open-weight [Qwen3.6-35B-A3B](https://huggingface.co/Qwen/Qwen3.6-35B-A3B), but at 44% and 58% (dense and late-interaction retrieval) against 83% and 87% for GPT-5.
- **Memory isn’t free.** Every held document lives in RAM, so in production you budget it per agent. We also never raised the 50-document ceiling, even though the agent hit it on about a fifth of its searches.

## Related ideas

We’re far from the only people moving state out of the prompt, and the area is moving fast. A few things worth reading:

- **Corpus as files.** [Coding agents are effective long-context processors](https://arxiv.org/abs/2603.20432) gives Codex the BrowseComp-Plus corpus as files to read with shell tools. [Direct corpus interaction](https://arxiv.org/abs/2605.05242) and [Dr-DCI](https://arxiv.org/abs/2606.14885) do something similar with a per-question workspace.
- **Search as code.** [Programmatic search agents](https://arxiv.org/abs/2610.06689) compare query-only, tool and code agents that share a workspace, and [OpenSaC](https://arxiv.org/abs/2610.25779) is a library for search as code. [Pi-Serini](https://arxiv.org/abs/2605.10848) caches deep BM25 rankings outside the context and pages through them. It found the same thing we did: going deeper buys recall.
- **Code filtering on the open web.** Anthropic’s [dynamic filtering](https://claude.com/blog/improved-web-search-with-dynamic-filtering) has the model filter web results with code before they reach its context.
- **Context management.** Meta’s [Context Language Models](https://arxiv.org/abs/2609.37725) go the other way: the model gets to edit its own context, which it treats as a file. [Scroll](https://arxiv.org/abs/2608.21690) treats each agent session as an environment the agent queries. Both are about managing what’s in the context. Ours is about never letting retrieved text in at all, and they fit together nicely.

## Conclusion

If you’re building a search agent, here’s the cheat sheet:

| If your agent… | Then… |
|---|---|
| misses evidence | search wider. Raise top-k before you engineer cleverer queries. |
| has a prompt that keeps growing | keep documents in program state and print one line per search |
| can’t safely run model-written code | read the same store through read and grep tools, at a cost of a few points |
| still has to drop context | summarise it rather than delete it. Deleting cost the reference agent 7 points. |
| has a weak retriever | fix retrieval first. Width won’t save you. |

The bigger lesson for me is that the harness around a model decides which strategies are even affordable. With a better harness, the dumbest strategy in the room, *just do wide searches*, turns out to be the right one.

Next up is getting smaller models to do this well, by distilling or fine-tuning the behaviour into them. More on that when there’s something to show.

## Acknowledgements

This was a spare-time project with Ismail Ben Ayed, Harshal Nandigramwar, Syed Qutub, Gehad Dahami, Dietlind Zühlke, N’Dah Jean Kouagou and Axel-Cyrille Ngonga Ngomo, from neuland.ai, TU Munich, TH Köln and the Data Science Group at Paderborn University. The [research page](#/research/agentic-search) has the full tables and ablations, and the [code is on GitHub](https://github.com/neulandAI/program-state-agents).

## Citation

```bibtex
@misc{torky2026programstate,
  title  = {Program-State Retrieval: Documents Belong
            in the Program, Not the Model Context},
  author = {Torky, Islam and Ben Ayed, Ismail
            and Nandigramwar, Harshal and Qutub, Syed
            and Dahami, Gehad and Z{\"u}hlke, Dietlind
            and Kouagou, N'Dah Jean
            and Ngonga Ngomo, Axel-Cyrille},
  year   = {2026},
  url    = {https://github.com/neulandAI/program-state-agents}
}
```
