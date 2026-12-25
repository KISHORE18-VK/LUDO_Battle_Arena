"""Database infrastructure.

MongoDB integration using Motor (async driver). Connection lifecycle is
managed by :class:`app.infrastructure.database.client.MongoDBClient`.
Route handlers access the database via dependency injection
(:func:`app.infrastructure.database.connection.get_database`).

Connectivity is NOT verified until :meth:`MongoDBClient.connect` is called
during application startup. Do not claim MongoDB works without an actual
connection test.
"""
