/* Copyright © 2012-2026 Richard Rodger and other contributors, MIT License. */
'use strict'

// A cache plugin with messages that can be made to fail, by means of the
// exported control object: `control.set = true` fails all set messages,
// `control.set = 2` lets one more set message pass.

var SenecaCache = require(
  '@seneca/' + (process.env.SENECA_CACHE_PLUGIN || 'memcached-cache'),
)

module.exports = function broken(options) {
  var seneca = this
  var control = { broken: true }

  var orig = seneca.add

  seneca.add = function (criteria, fn) {
    return orig.call(seneca, criteria, function (args, callback, meta) {
      if (criteria.role && criteria.role === 'cache' && control[criteria.cmd]) {
        if (control[criteria.cmd] === true) {
          return callback(new Error('Invalid implementation'))
        }

        // Number if lives left

        --control[criteria.cmd]
        if (control[criteria.cmd] === 0) {
          control[criteria.cmd] = true
        }
      }

      return fn.call(this, args, callback, meta)
    })
  }

  var result = SenecaCache.call(seneca, options)

  result.exports = {
    control: control,
  }

  seneca.add = orig

  return result
}

module.exports.defaults = SenecaCache.defaults
module.exports.errors = SenecaCache.errors
