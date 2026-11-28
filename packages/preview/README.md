# Preview content

Sample content used to develop and deploy the site preview. This package follows
`mimifuwa.cc-content`'s layout so both repositories pass through the same Ox
Content and structured-data pipelines:

```text
articles/
  posts/
  works/
data/
  site-content.json
```

All articles, people, organizations, projects, dates, links, and descriptions
here are fictional placeholders for checking page layouts. Use `CONTENT_DIR`
and `CONTENT_DATA_DIR` to select real content when building or deploying.
