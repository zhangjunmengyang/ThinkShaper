# Search brief

Orbit is a fictional offline notebook. Some readers open it to find a single saved thought. Others keep searching for the rest of the session.

## Scan

Read every note on each query. The first search can start immediately, but a new query means another pass through the notebook.

## Index

Build an in-memory index when the notebook opens. Pay the startup cost once per session, then reuse the index for each query.

## Decision

Count startup time in the total. At what point does the index win? What would you recommend for a reader who searches once?

| Example costs | Scan | Index |
| --- | ---: | ---: |
| Startup | 0 ms | 120 ms |
| Per query | 42 ms | 6 ms |

These numbers are illustrative. Try changing the query count in the cost explorer on the canvas.
