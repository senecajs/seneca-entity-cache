/* Copyright © 2012-2026 Richard Rodger and other contributors, MIT License. */
'use strict'

// NOTE: runs multiple times (via package.json script) to test multiple cache servers
// needs memcached and redis running for tests

const Crypto = require('node:crypto')
const { describe, test } = require('node:test')
const assert = require('node:assert/strict')

const Seneca = require('seneca')
const EntityCache = require('..')

const SENECA_CACHE_PLUGIN = process.env.SENECA_CACHE_PLUGIN || 'memcached-cache'

const CACHE_OPTIONS = {
  cache: {},
  'memcached-cache': {
    servers: [
      (process.env.SENECA_TEST_MEMCACHED_HOST || '127.0.0.1') +
        ':' +
        (process.env.SENECA_TEST_MEMCACHED_PORT || '11311'),
    ],
  },
  'redis-cache': {
    redis: {
      host: process.env.SENECA_TEST_REDIS_HOST || '127.0.0.1',
      port: parseInt(process.env.SENECA_TEST_REDIS_PORT || '16381', 10),
    },
  },
}[SENECA_CACHE_PLUGIN]

describe('entity-cache with @seneca/' + SENECA_CACHE_PLUGIN, () => {
  test('does not damage entities placed into LRUCache', async (t) => {
    var seneca = await seneca_instance(t).ready()

    var id = seneca.util.Nid()

    var qaz0 = await seneca.entity('qaz').data$({ id$: id, a: 1, b: 2 }).save$()
    qaz0.c = 3

    var qaz0a1 = await seneca.entity('qaz').load$(id)
    qaz0a1.d = 4

    var qaz0a2 = await seneca.entity('qaz').load$(id)
    qaz0a2.e = 5

    var qaz0as = await qaz0a2.save$()

    assert.deepEqual(qaz0.data$(false), { id: id, a: 1, b: 2, c: 3 })
    assert.deepEqual(qaz0a1.data$(false), { id: id, a: 1, b: 2, d: 4 })
    assert.deepEqual(qaz0a2.data$(false), { id: id, a: 1, b: 2, e: 5 })
    assert.deepEqual(qaz0as.data$(false), { id: id, a: 1, b: 2, e: 5 })

    has_fields(await get_stats(seneca), {
      set: 2,
      get: 2,
      vinc: 1,
      vadd: 1,
      vmiss: 0,
      vhit: 2,
      hot_hit: 2,
      net_hit: 0,
      hot_miss: 0,
      net_miss: 0,
      drop: 0,
      cache_errs: 0,
      hotsize: 2,
    })

    var hot_keys = await seneca.post('plugin:entity-cache,list:hot-keys')

    assert.deepEqual(hot_keys, {
      keys: ['SE~d~2~-/-/qaz~' + id, 'SE~d~1~-/-/qaz~' + id],
    })

    await seneca.post('plugin:entity-cache,clear:hot-keys')

    hot_keys = await seneca.post('plugin:entity-cache,list:hot-keys')

    assert.deepEqual(hot_keys, {
      keys: [],
    })

    var qaz0c = await seneca.entity('qaz').load$(id)
    assert.deepEqual(qaz0c.data$(false), { id: id, a: 1, b: 2, e: 5 })

    var memdata = await seneca.post('role:mem-store,cmd:dump')
    var qaz1md = { ...memdata[void 0].qaz[id] }
    qaz1md.id = seneca.util.Nid()
    qaz1md.a = 2
    memdata[void 0].qaz[qaz1md.id] = qaz1md

    var qaz1 = await seneca.entity('qaz').load$(qaz1md.id)
    assert.deepEqual(qaz1.data$(false), { id: qaz1md.id, a: 2, b: 2, e: 5 })

    hot_keys = await seneca.post('plugin:entity-cache,list:hot-keys')

    assert.deepEqual(hot_keys, {
      keys: ['SE~d~1~-/-/qaz~' + qaz1md.id, 'SE~d~2~-/-/qaz~' + id],
    })
  })

  test('writes then reads a record', async (t) => {
    var seneca = await seneca_instance(t).ready()

    var type = make_type()
    var entry = seneca.make(type, { a: 1 })

    // Save

    var saved = await call(entry, 'save$')
    assert.equal(saved.a, entry.a)

    has_fields(await get_stats(seneca), {
      set: 1,
      get: 0,
      vinc: 0,
      vadd: 1,
      vmiss: 0,
      vhit: 0,
      hot_hit: 0,
      net_hit: 0,
      hot_miss: 0,
      net_miss: 0,
      drop: 0,
      cache_errs: 0,
      hotsize: 1,
    })

    // Load

    var loaded = await call(seneca.make(type), 'load$', saved.id)
    assert.equal(loaded.a, entry.a)
    assert.equal(loaded.id, saved.id)

    has_fields(await get_stats(seneca), {
      set: 1,
      get: 1,
      vinc: 0,
      vadd: 1,
      vmiss: 0,
      vhit: 1,
      hot_hit: 1,
      net_hit: 0,
      hot_miss: 0,
      net_miss: 0,
      drop: 0,
      cache_errs: 0,
      hotsize: 1,
    })

    // Remove

    await call(loaded, 'remove$')

    has_fields(await get_stats(seneca), {
      set: 1,
      get: 1,
      vinc: 0,
      vadd: 1,
      vmiss: 0,
      vhit: 1,
      hot_hit: 1,
      net_hit: 0,
      hot_miss: 0,
      net_miss: 0,
      drop: 1,
      cache_errs: 0,
      hotsize: 1,
    })
  })

  test('writes then reads a record with no hotcache', async (t) => {
    var seneca = await seneca_instance(t, { hot: false }).ready()

    var type = make_type()
    var entry = seneca.make(type, { a: 1 })

    // Save

    var saved = await call(entry, 'save$')
    assert.equal(saved.a, entry.a)

    has_fields(await get_stats(seneca), {
      set: 1,
      get: 0,
      vinc: 0,
      vadd: 1,
      vmiss: 0,
      vhit: 0,
      hot_hit: 0,
      net_hit: 0,
      hot_miss: 0,
      net_miss: 0,
      drop: 0,
      cache_errs: 0,
      hotsize: -1,
    })

    // Load

    var loaded = await call(seneca.make(type), 'load$', saved.id)
    assert.equal(loaded.a, entry.a)
    assert.equal(loaded.id, saved.id)

    has_fields(await get_stats(seneca), {
      set: 1,
      get: 1,
      vinc: 0,
      vadd: 1,
      vmiss: 0,
      vhit: 1,
      hot_hit: 0,
      net_hit: 1,
      hot_miss: 1,
      net_miss: 0,
      drop: 0,
      cache_errs: 0,
      hotsize: -1,
    })

    // Remove

    await call(loaded, 'remove$')

    has_fields(await get_stats(seneca), {
      set: 1,
      get: 1,
      vinc: 0,
      vadd: 1,
      vmiss: 0,
      vhit: 1,
      hot_hit: 0,
      net_hit: 1,
      hot_miss: 1,
      net_miss: 0,
      drop: 1,
      cache_errs: 0,
      hotsize: -1,
    })
  })

  test('updates a record', async (t) => {
    var seneca = await seneca_instance(t).ready()

    var type = make_type()
    var entry = seneca.make(type, { a: 1 })

    // Save

    var saved = await call(entry, 'save$')
    var id = saved.id
    saved.b = 5

    has_fields(await get_stats(seneca), {
      set: 1,
      get: 0,
      vinc: 0,
      vadd: 1,
      vmiss: 0,
      vhit: 0,
      hot_hit: 0,
      net_hit: 0,
      hot_miss: 0,
      net_miss: 0,
      drop: 0,
      cache_errs: 0,
      hotsize: 1,
    })

    // Update

    var modified = await call(saved, 'save$')
    assert.equal(modified.b, 5)
    assert.equal(modified.id, id)

    has_fields(await get_stats(seneca), {
      set: 2,
      get: 0,
      vmiss: 0,
      vhit: 0,
      hot_hit: 0,
      net_hit: 0,
      hot_miss: 0,
      net_miss: 0,
      drop: 0,
      cache_errs: 0,
    })

    // Load

    var loaded = await call(seneca.make(type), 'load$', id)
    assert.equal(loaded.a, 1)
    assert.equal(loaded.b, 5)
    assert.equal(loaded.id, id)

    has_fields(await get_stats(seneca), {
      set: 2,
      get: 1,
      vmiss: 0,
      vhit: 1,
      hot_hit: 1,
      net_hit: 0,
      hot_miss: 0,
      net_miss: 0,
      drop: 0,
      cache_errs: 0,
    })

    // Remove

    await call(loaded, 'remove$')

    has_fields(await get_stats(seneca), {
      set: 2,
      get: 1,
      vmiss: 0,
      vhit: 1,
      hot_hit: 1,
      net_hit: 0,
      hot_miss: 0,
      net_miss: 0,
      drop: 1,
      cache_errs: 0,
    })
  })

  describe('save()', () => {
    test('handles errors in upstream cache (incr)', async (t) => {
      var seneca = await broken_instance(t).ready()

      var control = seneca.export(SENECA_CACHE_PLUGIN + '/control')
      control.incr = true

      var type = make_type()
      var entry = seneca.make(type, { a: 1 })

      // Save

      await fails(entry, 'save$', /Invalid implementation/)

      has_fields(await get_stats(seneca), {
        set: 0,
        get: 0,
        vinc: 0,
        vadd: 0,
        vmiss: 0,
        vhit: 0,
        hot_hit: 0,
        net_hit: 0,
        hot_miss: 0,
        net_miss: 0,
        drop: 0,
        cache_errs: 1,
        hotsize: 0,
      })
    })

    test('handles errors lower priority entity service', async (t) => {
      var seneca = closing(t, Seneca().test().quiet())
      seneca.use('@seneca/entity')
      seneca.use('@seneca/' + SENECA_CACHE_PLUGIN, CACHE_OPTIONS)
      await seneca.ready()

      seneca.add(
        { sys: 'entity', cmd: 'save' },
        function bad_entity_save(ignore, callback) {
          return callback(new Error('Bad entity service'))
        },
      )

      seneca.use(EntityCache)
      await seneca.ready()

      var type = make_type()
      var entry = seneca.make(type, { a: 1 })

      // Save

      await fails(entry, 'save$', /Bad entity service/)
    })

    test('handles upstream error when updating a record (writeData)', async (t) => {
      var seneca = await broken_instance(t).ready()

      var control = seneca.export(SENECA_CACHE_PLUGIN + '/control')

      var type = make_type()
      var entry = seneca.make(type, { a: 1 })

      // Save

      var saved = await call(entry, 'save$')
      assert.ok(saved)
      saved.b = 5

      // Update

      control.set = true

      await fails(saved, 'save$', /Invalid implementation/)

      // Remove

      control.set = false

      await call(saved, 'remove$')

      has_fields(await get_stats(seneca), {
        set: 1,
        get: 0,
        vadd: 1,
        vmiss: 0,
        vhit: 0,
        hot_hit: 0,
        net_hit: 0,
        hot_miss: 0,
        net_miss: 0,
        drop: 1,
        cache_errs: 1,
      })
    })
  })

  describe('load()', () => {
    test('happy-load', async (t) => {
      var seneca = await seneca_instance(t).ready()

      var type = make_type()
      var entry = seneca.make(type, { a: 1, b: 2, c: 3 })

      // Save

      var saved = await call(entry, 'save$')
      assert.ok(saved)

      var loaded = await call(seneca.make(type), 'load$', { id: saved.id })
      assert.ok(loaded)

      assert.deepEqual(loaded.data$(false), {
        a: 1,
        b: 2,
        c: 3,
        id: saved.id,
      })

      assert.ok(loaded.cache$)

      await call(saved, 'remove$')
    })

    test('handles an object criteria', async (t) => {
      var seneca = await seneca_instance(t).ready()

      var type = make_type()
      var entry = seneca.make(type, { a: 1 })

      // Save

      var saved = await call(entry, 'save$')
      assert.ok(saved)

      var loaded = await call(seneca.make(type), 'load$', { a: 1 })
      assert.ok(loaded)

      assert.equal(loaded.cache$, undefined)

      await call(saved, 'remove$')
    })

    test('skips an object criteria with multiple keys', async (t) => {
      var seneca = await seneca_instance(t).ready()

      var type = make_type()
      var entry = seneca.make(type, { a: 1 })

      // Save

      var saved = await call(entry, 'save$')
      assert.ok(saved)

      var loaded = await call(seneca.make(type), 'load$', {
        id: saved.id,
        a: 1,
      })
      assert.ok(loaded)

      assert.equal(loaded.cache$, undefined)

      await call(saved, 'remove$')
    })

    test('skips-fields', async (t) => {
      var seneca = await seneca_instance(t).ready()

      var type = make_type()
      var entry = seneca.make(type, { a: 1, b: 2, c: 3 })

      // Save

      var saved = await call(entry, 'save$')
      assert.ok(saved)

      var loaded = await call(seneca.make(type), 'load$', {
        id: saved.id,
        fields$: ['a', 'b'],
      })
      assert.ok(loaded)

      assert.deepEqual(loaded.data$(false), {
        a: 1,
        b: 2,
        id: saved.id,
      })

      assert.equal(loaded.cache$, undefined)

      await call(saved, 'remove$')
    })

    test('handles a number id', async (t) => {
      var seneca = await seneca_instance(t).ready()

      var type = make_type()
      var entry = seneca.make(type, { a: 10 })

      // Save

      var saved = await call(entry, 'save$')
      assert.ok(saved)

      var loaded = await call(seneca.make(type), 'load$', 123)
      assert.equal(loaded, null)

      await call(saved, 'remove$')
    })

    test('reports miss when item not found', async (t) => {
      var seneca = seneca_instance(t)

      var type = make_type()

      var loaded = await call(seneca.make(type), 'load$', 'unknown')
      assert.equal(loaded, null)

      has_fields(await get_stats(seneca), {
        set: 0,
        get: 1,
        vinc: 0,
        vadd: 0,
        vmiss: 1,
        vhit: 0,
        hot_hit: 0,
        net_hit: 0,
        hot_miss: 0,
        net_miss: 0,
        drop: 0,
        cache_errs: 0,
        hotsize: 0,
      })
    })

    test('adds a record from full cache to hot cache', async (t) => {
      var seneca = await seneca_instance(t).ready()

      var type = make_type()
      var entry = seneca.make(type, { a: 1 })

      // Save

      var saved = await call(entry, 'save$')
      assert.ok(saved)
      assert.equal(saved.a, entry.a)

      // Add entity-cache

      // Load

      var loaded = await call(seneca.make(type), 'load$', saved.id)
      assert.equal(loaded.a, entry.a)
      assert.equal(loaded.id, saved.id)

      has_fields(await get_stats(seneca), {
        set: 1,
        get: 1,
        vinc: 0,
        vadd: 1,
        vmiss: 0,
        vhit: 1,
        hot_hit: 1,
        net_hit: 0,
        hot_miss: 0,
        net_miss: 0,
        drop: 0,
        cache_errs: 0,
        hotsize: 1,
      })

      // Remove

      await call(loaded, 'remove$')
    })

    test('handles evicted value from hot cache', async (t) => {
      var seneca = await seneca_instance(t, { maxhot: 1 }).ready()

      var type = make_type()
      var entry = seneca.make(type, { a: 1 })

      // Save

      var saved1 = await call(entry, 'save$')
      assert.equal(saved1.a, entry.a)

      // Save another

      var another = seneca.make(type, { a: 2 })
      var saved2 = await call(another, 'save$')

      // Load

      var loaded = await call(seneca.make(type), 'load$', saved1.id)
      assert.equal(loaded.a, entry.a)
      assert.equal(loaded.id, saved1.id)

      has_fields(await get_stats(seneca), {
        set: 2,
        get: 1,
        vinc: 0,
        vadd: 2,
        vmiss: 0,
        vhit: 1,
        hot_hit: 0,
        net_hit: 1,
        hot_miss: 1,
        net_miss: 0,
        drop: 0,
        cache_errs: 0,
        hotsize: 1,
      })

      // Remove

      await call(saved1, 'remove$')
      await call(saved2, 'remove$')
    })

    test('handles evicted value from hot cache and upstream', async (t) => {
      var seneca = await seneca_instance(t, { maxhot: 1 }).ready()

      var type = make_type()
      var entry = seneca.make(type, { a: 1 })

      // Save

      var saved1 = await call(entry, 'save$')
      assert.equal(saved1.a, entry.a)

      // Save another

      var another = seneca.make(type, { a: 2 })
      var saved2 = await call(another, 'save$')

      // Drop from upstream cache

      var result = await seneca.post(
        'role:cache, cmd:delete, key:SE~d~1~-/-/' + type + '~' + saved1.id,
      )
      assert.ok(result)

      // Load

      var loaded = await call(seneca.make(type), 'load$', saved1.id)
      assert.equal(loaded.a, entry.a)
      assert.equal(loaded.id, saved1.id)

      has_fields(await get_stats(seneca), {
        set: 3,
        get: 1,
        vinc: 0,
        vadd: 2,
        vmiss: 0,
        vhit: 1,
        hot_hit: 0,
        net_hit: 0,
        hot_miss: 1,
        net_miss: 1,
        drop: 0,
        cache_errs: 0,
        hotsize: 1,
      })

      // Remove

      await call(saved1, 'remove$')
      await call(saved2, 'remove$')
    })

    test('errors on failed upstream vkey lookup', async (t) => {
      var seneca = await broken_instance(t).ready()

      var type = make_type()

      var control = seneca.export(SENECA_CACHE_PLUGIN + '/control')
      control.get = true

      await fails(
        seneca.make(type),
        'load$',
        /Invalid implementation/,
        'unknown',
      )

      has_fields(await get_stats(seneca), {
        set: 0,
        get: 0,
        vinc: 0,
        vadd: 0,
        vmiss: 0,
        vhit: 0,
        hot_hit: 0,
        net_hit: 0,
        hot_miss: 0,
        net_miss: 0,
        drop: 0,
        cache_errs: 1,
        hotsize: 0,
      })
    })

    test('passes lower priority load error', async (t) => {
      var seneca = seneca_instance(t).quiet()
      await seneca.ready()

      seneca.add({ sys: 'entity', cmd: 'load' }, function (ignore, callback) {
        return callback(new Error('Bad entity service'))
      })

      var type = make_type()

      await fails(seneca.make(type), 'load$', /Bad entity service/, 'unknown')
    })

    test('handles upstream cache get error after value evicted from hot cache', async (t) => {
      var seneca = await broken_instance(t, { maxhot: 1 }).ready()

      var control = seneca.export(SENECA_CACHE_PLUGIN + '/control')
      control.get = false

      var type = make_type()
      var entry = seneca.make(type, { a: 1 })

      // Save

      var saved1 = await call(entry, 'save$')
      assert.equal(saved1.a, entry.a)

      // Save another

      var another = seneca.make(type, { a: 2 })
      var saved2 = await call(another, 'save$')

      // Load

      control.get = 1

      await fails(
        seneca.make(type),
        'load$',
        /Invalid implementation/,
        saved1.id,
      )

      control.get = false

      has_fields(await get_stats(seneca), {
        set: 2,
        get: 1,
        vinc: 0,
        vadd: 2,
        vmiss: 0,
        vhit: 1,
        hot_hit: 0,
        net_hit: 0,
        hot_miss: 1,
        net_miss: 0,
        drop: 0,
        cache_errs: 1,
        hotsize: 1,
      })

      // Remove

      await call(saved1, 'remove$')
      await call(saved2, 'remove$')
    })

    test('handles upstream cache set error after value evicted upstream', async (t) => {
      var seneca = await broken_instance(t, { hot: false }).ready()

      var control = seneca.export(SENECA_CACHE_PLUGIN + '/control')

      var type = make_type()
      var saved = await call(seneca.make(type, { a: 1 }), 'save$')

      await seneca.post(
        'role:cache, cmd:delete, key:SE~d~1~-/-/' + type + '~' + saved.id,
      )

      control.set = true

      await fails(
        seneca.make(type),
        'load$',
        /Invalid implementation/,
        saved.id,
      )

      control.set = false

      has_fields(await get_stats(seneca), {
        set: 1,
        net_miss: 1,
        cache_errs: 1,
      })
    })
  })

  describe('remove()', () => {
    test('passes lower priority remove error', async (t) => {
      var seneca = seneca_instance(t).quiet()

      var type = make_type()

      await seneca.ready()

      seneca.add({ sys: 'entity', cmd: 'remove' }, function (ignore, callback) {
        return callback(new Error('Bad entity service'))
      })

      await fails(
        seneca.make(type, { id: 'none' }),
        'remove$',
        /Bad entity service/,
      )
    })

    test('skips unsupported id types', async (t) => {
      var seneca = seneca_instance(t)

      var type = make_type()
      var entry = seneca.make(type, { b: '123', a: 4 })

      await call(entry, 'remove$')
    })

    test('errors on upstream set error', async (t) => {
      var seneca = await broken_instance(t).ready()

      var type = make_type()

      var control = seneca.export(SENECA_CACHE_PLUGIN + '/control')
      control.set = true

      await fails(
        seneca.make(type, { id: 'none' }),
        'remove$',
        /Invalid implementation/,
      )

      has_fields(await get_stats(seneca), {
        set: 0,
        get: 0,
        vinc: 0,
        vadd: 0,
        vmiss: 0,
        vhit: 0,
        hot_hit: 0,
        net_hit: 0,
        hot_miss: 0,
        net_miss: 0,
        drop: 0,
        cache_errs: 1,
        hotsize: 0,
      })
    })
  })

  describe('list()', () => {
    test('returns list of entries', async (t) => {
      var seneca = seneca_instance(t)

      var entry = seneca.make('foo', { a: 4 })
      var saved = await call(entry, 'save$')
      assert.ok(saved)

      var list = await call(entry, 'list$')
      assert.equal(list.length, 1)

      await call(saved, 'remove$')
    })

    test('returns empty list', async (t) => {
      var seneca = await seneca_instance(t).ready()

      var entry = seneca.make('foo', { a: 5 })
      var list = await call(entry, 'list$')
      assert.equal(list.length, 0)
    })
  })

  describe('registerHandlers()', () => {
    test('registers plugin with entities setting (object)', async (t) => {
      await caches_base_test_only(t, [{ base: 'test' }])
    })

    test('registers plugin with entities setting (string)', async (t) => {
      await caches_base_test_only(t, ['-/test/-'])
    })

    test('registers plugin with a partial entities setting', async (t) => {
      // null and undefined are the same as a part that is not given
      await caches_base_test_only(t, [
        { zone: undefined, base: 'test', name: null },
      ])
    })

    test('caches no entities with an empty entities setting', async (t) => {
      var seneca = await seneca_instance(t, { entities: [] }).ready()
      var saved = await call(seneca.make('foo', { a: 1 }), 'save$')
      var loaded = await call(seneca.make('foo'), 'load$', saved.id)
      assert.equal(loaded.a, 1)
      has_fields(await get_stats(seneca), { set: 0, get: 0, hotsize: 0 })
    })

    test('caches the entities of every store', async (t) => {
      var seneca = closing(t, Seneca().test())
      seneca.use('@seneca/entity')
      seneca.use('@seneca/mem-store$bar', { map: { '-/bar/-': '*' } })
      seneca.use('@seneca/' + SENECA_CACHE_PLUGIN, CACHE_OPTIONS)
      seneca.use('..')
      await seneca.ready()

      for (var base of ['foo', 'bar']) {
        var ent = await call(seneca.make(base, 'zed', { a: 1 }), 'save$')
        var loaded = await call(seneca.make(base, 'zed'), 'load$', ent.id)
        assert.equal(loaded.a, 1)
        await call(loaded, 'remove$')
        assert.equal(
          await call(seneca.make(base, 'zed'), 'load$', ent.id),
          null,
        )
      }

      has_fields(await get_stats(seneca), { set: 2, hot_hit: 2, drop: 2 })
    })
  })

  test('caches messages with the old role:entity pattern', async (t) => {
    var seneca = await seneca_instance(t).ready()

    var foo = seneca.make('foo', { a: 1 })
    var saved = await seneca.post('role:entity,cmd:save,name:foo', { ent: foo })
    var loaded = await seneca.post('role:entity,cmd:load,name:foo', {
      qent: foo,
      q: { id: saved.id },
    })
    assert.equal(loaded.a, 1)
    has_fields(await get_stats(seneca), { set: 1, hot_hit: 1 })
  })

  test('gives the cache keys of an entity in cache$', async (t) => {
    var seneca = await seneca_instance(t).ready()

    var saved = await call(seneca.make('foo', { a: 1 }), 'save$')
    var data_key = 'SE~d~1~-/-/foo~' + saved.id
    assert.deepEqual(saved.cache$, { k: data_key })

    var loaded = await call(seneca.make('foo'), 'load$', saved.id)
    assert.deepEqual(loaded.cache$, {
      k: data_key,
      v: 'SE~v~-/-/foo~' + saved.id,
    })
  })

  test('expires the entries of the hot cache', async (t) => {
    var seneca = await seneca_instance(t, { maxage: 50 }).ready()

    var saved = await call(seneca.make('foo', { a: 1 }), 'save$')
    await new Promise((resolve) => setTimeout(resolve, 100))

    var loaded = await call(seneca.make('foo'), 'load$', saved.id)
    assert.equal(loaded.a, 1)
    has_fields(await get_stats(seneca), { hot_hit: 0, hot_miss: 1, net_hit: 1 })
  })

  test('options', async (t) => {
    async function options(given) {
      var seneca = await seneca_instance(t, given).ready()
      var { errors, ...options } = seneca.find_plugin('entity-cache').options
      return options
    }

    var defaults = {
      prefix: 'SE',
      maxhot: 1111,
      maxage: 22222,
      expires: 3600,
      hot: true,
    }
    assert.deepEqual(await options(), defaults)

    var given = {
      prefix: 'foo',
      maxhot: 11,
      maxage: 222,
      expires: 33,
      hot: false,
      entities: ['foo', 'foo/bar', { zone: 'z', base: 'b', name: 'n' }],
    }
    assert.deepEqual(await options(given), given)
  })

  test('invalid options', async () => {
    for (var given of [
      { prefix: 1 },
      { maxhot: '11' },
      { maxage: '222' },
      { expires: '33' },
      { hot: 'yes' },
      { entities: 'foo' },
      { not_an_option: true },
    ]) {
      var errs = []
      var seneca = Seneca({ debug: { undead: true } })
        .test((err) => errs.push(err), 'silent')
        .use('@seneca/entity')
        .use(EntityCache, given)
      await seneca.ready()
      await seneca.close()

      assert.deepEqual(
        errs.map((err) => err.code),
        ['invalid_plugin_option'],
        JSON.stringify(given),
      )
    }
  })
})

async function caches_base_test_only(t, entities) {
  var seneca = seneca_instance(t, { entities })

  var entry = seneca.make('test', 'foo', { a: 4 })
  var saved = await call(entry, 'save$')
  assert.ok(saved)

  var outside = seneca.make('foo', { a: 4 })
  var outsideSaved = await call(outside, 'save$')

  has_fields(await get_stats(seneca), {
    set: 1,
    get: 0,
    vinc: 0,
    vadd: 1,
    vmiss: 0,
    vhit: 0,
    hot_hit: 0,
    net_hit: 0,
    hot_miss: 0,
    net_miss: 0,
    drop: 0,
    cache_errs: 0,
    hotsize: 1,
  })

  await call(saved, 'remove$')
  await call(outsideSaved, 'remove$')
}

function make_type() {
  return Crypto.randomBytes(8).toString('hex') + Date.now()
}

function seneca_instance(t, opts) {
  var seneca = closing(t, Seneca().test())
  seneca.use('@seneca/entity')
  seneca.use('@seneca/' + SENECA_CACHE_PLUGIN, CACHE_OPTIONS)
  seneca.use('..', opts)
  return seneca
}

// As seneca_instance, with a cache plugin that can be made to fail.
function broken_instance(t, opts) {
  var seneca = closing(t, Seneca().test().quiet())
  seneca.use('@seneca/entity')
  seneca.use('./broken', CACHE_OPTIONS)
  seneca.use(EntityCache, opts)
  return seneca
}

// Close the instance, and so the connection to the cache, after the test.
function closing(t, seneca) {
  t.after(() => seneca.close())
  return seneca
}

function get_stats(seneca) {
  return seneca.post('plugin:entity-cache,get:stats')
}

// Call an operation of a callback mode entity.
function call(ent, op, ...args) {
  return new Promise((resolve, reject) => {
    ent[op](...args, (err, out) => (err ? reject(err) : resolve(out)))
  })
}

// The operation replies with the expected error, and with no result.
async function fails(ent, op, expected, ...args) {
  var [err, out] = await new Promise((resolve) => {
    ent[op](...args, (...reply) => resolve(reply))
  })
  assert.ok(err instanceof Error)
  assert.match(err.message, expected)
  assert.ok(null == out)
}

// Each expected field is present in actual, with a strictly equal value.
function has_fields(actual, expected) {
  for (const name of Object.keys(expected)) {
    assert.deepEqual(actual[name], expected[name], name)
  }
}
