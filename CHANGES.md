# Changes

## 2.0.0 2026-12-25

* Seneca 4: the peer dependencies are `seneca` `^4.0.0` and
  `@seneca/entity` `^29.0.0`. Seneca 3 users stay on
  `@seneca/entity-cache@1`.
* Node.js 24 or later (`engines.node` `>=24`).
* The cache plugin has to be a version for Seneca 4, such as
  `@seneca/memcached-cache@3`, `@seneca/redis-cache@3` or
  `@seneca/cache@5`.
* The entity actions are registered as `sys:entity,cmd:save|load|remove`
  (were `role:entity`). Messages sent with `role:entity` are still cached,
  because `@seneca/entity` translates them.
* Options are checked: an option that does not exist, or that has a value
  of the wrong type, stops the plugin from loading.
* The `entities` option is declared and documented. It has to be an array:
  `null` is no longer accepted. Leave it out to cache all entities.
* Uses `lru-cache` 11 (was 6) for the hot cache, which is stricter:
  `maxhot` and `maxage` have to be whole numbers and not negative, and
  they cannot both be `0`. `list:hot-keys` no longer lists expired items.
* Fixed: `cache$.k` of a saved entity is the cache key. It was always
  `undefined`.
* Fixed: when an entity had to be read from the store again and the write
  to the cache then failed, `load$` did not reply until it timed out. It
  now gives the error of the cache.
* The default of `prefix` was wrong in one part of the README: it is `SE`.
* The tests use the Node.js test runner. `npm run services:up` starts the
  servers they need. The unused `bench` folder is removed.
