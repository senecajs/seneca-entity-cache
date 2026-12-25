# @seneca/entity-cache

[Seneca](http://senecajs.org) plugin providing simple id-based distributed entity caching.

[![npm version](https://img.shields.io/npm/v/@seneca/entity-cache.svg)](https://npmjs.com/package/@seneca/entity-cache)
[![build](https://github.com/senecajs/seneca-entity-cache/actions/workflows/build.yml/badge.svg)](https://github.com/senecajs/seneca-entity-cache/actions/workflows/build.yml)
[![Maintainability](https://api.codeclimate.com/v1/badges/fcf0b82a1fc420fe7c33/maintainability)](https://codeclimate.com/github/senecajs/seneca-entity-cache/maintainability)
[![DeepScan grade](https://deepscan.io/api/teams/5016/projects/12818/branches/203965/badge/grade.svg)](https://deepscan.io/dashboard#view=project&tid=5016&pid=12818&bid=203965)

| ![Voxgig](https://www.voxgig.com/res/img/vgt01r.png) | This open source module is sponsored and supported by [Voxgig](https://www.voxgig.com). |
|---|---|

## Install

Version 2 requires Seneca 4 and `@seneca/entity` 29 (Node.js 24 or later).
Seneca 3 users stay on `@seneca/entity-cache@1`.

```sh
npm install seneca@^4 @seneca/entity @seneca/entity-cache
```

You also need a plugin that provides the Seneca cache messages (`role:cache`).
Install one of:

* [@seneca/memcached-cache](https://github.com/senecajs/seneca-memcached-cache),
  which needs a [memcached](http://memcached.org/) server
* [@seneca/redis-cache](https://github.com/senecajs/seneca-redis-cache), which
  needs a [redis](http://redis.io) server
* [@seneca/cache](https://github.com/senecajs/seneca-cache), which keeps the
  cache in the memory of one process

## Quick Example

This module works by wrapping the data entity actions (<i>sys:entity, cmd:save, ...</i> etc). You just need to register it,
after `@seneca/entity`, your entity stores and the cache plugin:

```js
const Seneca = require('seneca')

const seneca = Seneca()
  .use('@seneca/entity')
  .use('@seneca/cache') // or @seneca/memcached-cache, or @seneca/redis-cache
  .use('@seneca/entity-cache')

async function run() {
  await seneca.ready()

  const item = await seneca.entity('item').data$({ price: 1 }).save$()
  const found = await seneca.entity('item').load$(item.id) // from the cache
  console.log(found.price) // 1

  const stats = await seneca.post('plugin:entity-cache,get:stats')
  console.log(stats.set, stats.hot_hit) // 1 1

  await seneca.close()
}

run()
```

Then just use data entities as normal. Except things will be a lot faster.

## More Examples

See [test/](test/) for usage examples.

## Motivation

This module is a plugin for the [Seneca framework](http://senecajs.org). 
It provides a data caching mechanism for [Seneca data entities](http://senecajs.org/data-entities.html).
Using this module will give your Seneca app a big performance boost.

The caching mechanism goes beyond simple key-based caching using
memcached.  In addition, a smaller "hot" cache is maintained within the
Node process. Data entities are given transient version numbers, and
these are used to synchronize the hot cache with memcached.

This plays nicely with multiple memcached instances, and allows Seneca apps to scale.

(See <a href="http://www.amazon.com/Beginning-Mobile-Application-Development-Cloud/dp/1118034694">chapter 8 of my book for details</a>, or read <i><a href="http://37signals.com/svn/posts/3113-how-key-based-cache-expiration-works">How key-based cache expiration works</a></i>)

## Support

If you are having difficulty, open an issue on the GitHub repo.

## API

<!--START:options-->

* `prefix` : string <i><small>"SE"</small></i>
* `maxhot` : number <i><small>1111</small></i>
* `maxage` : number <i><small>22222</small></i>
* `expires` : number <i><small>3600</small></i>
* `hot` : boolean <i><small>true</small></i>
* `entities` : array <i><small>not set</small></i>


Set plugin options when loading with:
```js


seneca.use('@seneca/entity-cache', { name: value, ... })


```


<small>Note: <code>foo.bar</code> in the list above means 
<code>{ foo: { bar: ... } }</code></small> 



<!--END:options-->


<!--START:action-list-->

* [clear:hot-keys,plugin:entity-cache](#-clearhotkeyspluginentitycache-)
* [get:stats,plugin:entity-cache](#-getstatspluginentitycache-)
* [list:hot-keys,plugin:entity-cache](#-listhotkeyspluginentitycache-)


<!--END:action-list-->

<!--START:action-desc-->

### &laquo; `clear:hot-keys,plugin:entity-cache` &raquo;

No description provided.



----------
### &laquo; `get:stats,plugin:entity-cache` &raquo;

No description provided.



----------
### &laquo; `list:hot-keys,plugin:entity-cache` &raquo;

No description provided.



----------


<!--END:action-desc-->




### Options

Here's how to set the options (the values shown are the defaults):

```js
seneca.use('@seneca/entity-cache', {
  prefix: 'SE',
  maxhot: 1111,
  maxage: 22222,
  expires: 3600,
  hot: true,
})
```

Where:

   * _prefix_: prefix string to namespace your cache (useful if your cache is used by other things)
   * _maxhot_: the maximum number of hot items to store in the running node process memory (a whole number)
   * _maxage_: how long to keep a hot item (in whole milliseconds)
   * _expires_: how long to store items (in seconds). This is sent to the cache plugin, and only `@seneca/memcached-cache` uses it: `@seneca/redis-cache` has its own `expire` option, and `@seneca/cache` does not expire items by this value
   * _hot_: set to `false` to turn off the hot cache
   * _entities_: the entities to cache, each a canon string (`'-/shop/-'`) or an object (`{ base: 'shop' }`). All entities are cached if this is not set, and none if it is an empty array

## Contributing

The [Senecajs org](https://github.com/senecajs/) encourages open participation. If you feel you can help in any way, be it with documentation, examples, extra testing, or new features please get in touch.

### Running tests

The tests run three times, against memcached, the in-memory cache and redis.
They use the Node.js test runner, and Docker for the two servers:

```bash
npm install
npm run services:up
npm test
npm run services:down
```

To use other servers, set `SENECA_TEST_MEMCACHED_HOST`,
`SENECA_TEST_MEMCACHED_PORT` (11311), `SENECA_TEST_REDIS_HOST` and
`SENECA_TEST_REDIS_PORT` (16381).

## Background

This plugin provides id-based distributed entity caching for the Seneca framework.
