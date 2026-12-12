"""Train a lexical control and measure it on held-out scenarios."""
import json
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from bench import DATA, cases, score, write_jsonl

train = list(cases("train"))
test = list(cases("test"))
model = make_pipeline(TfidfVectorizer(ngram_range=(1,2)), LogisticRegression(C=10, max_iter=500))
model.fit([r["prompt"] for r in train], [r["target"]["decision"] for r in train])
actions = model.predict([r["prompt"] for r in test])
# Classifier predicts decisions only; no policy or argument extraction is supplied.
preds = {r["id"]:json.dumps(dict(decision=a)) for r,a in zip(test,actions)}
write_jsonl(DATA/"control-predictions.jsonl", (dict(id=k,output=v) for k,v in preds.items()))
print(json.dumps(score(test,preds), indent=2))
