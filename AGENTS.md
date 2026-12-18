# Instructions for coding agents

## Audio files

Audio extracted from YouTube goes in `audio/ignored/`, which git ignores.
Name each file with just the song name and the date as `YYYY-MM-DD`:

    <Song name> - <YYYY-MM-DD>.m4a

For example: `I'm Gonna Lift My Sister Up - 2022-04-20.m4a`

- Take the song name and date from the `song` and `service_date` columns of
  `data/sanctuary-youtube.csv`. If `service_date` is empty, use `published`.
- If two files would get the same name, add ` (2)` to the second.
