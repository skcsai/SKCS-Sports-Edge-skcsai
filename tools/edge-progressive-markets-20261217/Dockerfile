FROM acrskcsedgec8a62a614c.azurecr.io/edge-prod@sha256:a7f4d81cdbcb22a91b32133f35f8803a8764ccab0445c0990438f19d59c3e5d8
WORKDIR /usr/src/app
RUN echo '68ea57123f3f4f7724d064ad036857c669058183124c2acecba2605bab6fe9f6  public/sports-match-hub.html' | sha256sum -c - && echo '5631c958255a0a8480ae4bb26175a2a812dc9e5538cb65008d81f941031a66b2  public/js/sports-match-hub-evidence.js' | sha256sum -c - && echo '3239759ad063e7cb6384eef5b616580452595004e3ce6e9e5390675c71d41721  api/evidence/nations-league.js' | sha256sum -c -
COPY sports-match-hub.html public/sports-match-hub.html
COPY sports-match-hub-evidence.js public/js/sports-match-hub-evidence.js
COPY nations-league.js api/evidence/nations-league.js
COPY progressive-market-view.cjs progressive-market-policy.cjs utc-release-view.cjs lib/
COPY utc-release-view.cjs progressive-market-view.test.cjs progressive-market-view.cjs progressive-market-policy.cjs sports-match-hub-evidence.js nations-league.js /tmp/skcs-ui-proofs/
RUN cd /tmp/skcs-ui-proofs && node --check nations-league.js && node --check sports-match-hub-evidence.js && node --test progressive-market-view.test.cjs
RUN printf 'PINNED_EDGE_TIMELINE_MODULE:' && find /usr/src/app -type f -iname '*timelinePlayerMarketProjection*' -not -path '*/node_modules/*' -print && printf ':END_PINNED_EDGE_TIMELINE_MODULE\n'
