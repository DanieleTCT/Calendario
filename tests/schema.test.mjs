import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

const owner = '00000000-0000-4000-8000-000000000001'
const editor = '00000000-0000-4000-8000-000000000002'
const viewer = '00000000-0000-4000-8000-000000000003'
const outsider = '00000000-0000-4000-8000-000000000004'
const calendar = '10000000-0000-4000-8000-000000000001'
const otherCalendar = '10000000-0000-4000-8000-000000000002'
const item = '20000000-0000-4000-8000-000000000001'
const sharedItem = '20000000-0000-4000-8000-000000000002'
const personalItem = '20000000-0000-4000-8000-000000000003'
const session = '30000000-0000-4000-8000-000000000001'
const choice = '40000000-0000-4000-8000-000000000001'
const playlist = '50000000-0000-4000-8000-000000000001'
const legacyQueue = '50000000-0000-4000-8000-000000000002'
const secondLegacyQueue = '50000000-0000-4000-8000-000000000003'
const file = `${calendar}/audio.mp3`
const nextAudioFile = `${calendar}/second-track.ogg`
const legacyAudioFile = `${calendar}/legacy-track.flac`
const videoFile = `${calendar}/video.mp4`

test('schema idempotente e autorizzazioni per calendari, file e Watch-decider', async () => {
  const db = new PGlite({ extensions: { pgcrypto } })
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      alter role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key, email text);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to authenticated;
      grant execute on function auth.uid() to authenticated;
      create schema storage;
      create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
      create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, metadata jsonb);
      alter table storage.objects enable row level security;
      grant usage on schema storage to authenticated;
      grant select, insert, delete on storage.objects to authenticated;
      create schema realtime;
      create table realtime.messages (extension text);
      alter table realtime.messages enable row level security;
      grant usage on schema realtime to authenticated;
      grant select, insert on realtime.messages to authenticated;
      create function realtime.topic() returns text language sql stable as $$
        select current_setting('request.jwt.claim.topic', true)
      $$;
      grant execute on function realtime.topic() to authenticated;
      create publication supabase_realtime;
    `)
    const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8')
    await db.exec(schema)
    await db.exec(schema)
    for (const [id, email] of [[owner, 'owner@example.test'], [editor, 'editor@example.test'], [viewer, 'viewer@example.test'], [outsider, 'other@example.test']]) {
      await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email])
    }

    async function as(id) {
      await db.exec('reset role')
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id])
      await db.exec('set role authenticated')
    }
    async function rows(sql, params = []) {
      return (await db.query(sql, params)).rows
    }

    assert.equal((await rows("select file_size_limit from storage.buckets where id = 'family-shared'"))[0].file_size_limit, null)
    await as(owner)
    await db.query('insert into public.calendars (id, name, created_by) values ($1, $2, $3)', [calendar, 'Famiglia', owner])
    assert.equal((await rows('select id, name, created_by, created_at, sync_updated_at from public.calendars')).length, 1)
    await assert.rejects(() => rows('select * from public.calendars'))
    await db.query("select set_config('request.jwt.claim.topic', $1, false)", [`shared-stream:${calendar}`])
    await db.query("insert into realtime.messages (extension) values ('broadcast')")
    assert.equal((await rows('select extension from realtime.messages')).length, 1)
    assert.ok((await rows('select sync_updated_at from public.calendars where id = $1', [calendar]))[0].sync_updated_at)
    const code = (await rows('select public.get_calendar_invite_code($1) as code', [calendar]))[0].code
    await as(editor)
    await db.query('select public.join_calendar_with_code($1)', [code])
    await as(viewer)
    await db.query('select public.join_calendar_with_code($1)', [code])
    await db.exec('reset role')
    await db.exec('set role service_role')
    await db.query('insert into public.google_calendar_connections (user_id, calendar_id, refresh_token_encrypted) values ($1, $2, $3)', [owner, calendar, 'encrypted-owner-token'])
    await db.query(`insert into public.google_calendar_events
      (user_id, calendar_id, google_calendar_id, event_id, title, starts_at, ends_at, tags)
      values ($1, $2, 'owner@example.test', 'owner-event', 'Privato Google', now(), now(), array['Google Calendar']),
             ($3, $2, 'viewer@example.test', 'viewer-event', 'Google personale', now(), now(), array['Google Calendar'])`,
    [owner, calendar, viewer])
    await as(viewer)
    assert.deepEqual((await rows('select title from public.google_calendar_events')).map((row) => row.title), ['Google personale'])
    await assert.rejects(() => rows('select refresh_token_encrypted from public.google_calendar_connections'))
    await as(owner)
    assert.deepEqual((await rows('select title from public.google_calendar_events')).map((row) => row.title), ['Privato Google'])
    await as(viewer)
    await assert.rejects(() => db.query('select public.get_calendar_invite_code($1)', [calendar]))
    await assert.rejects(() => db.query('select public.get_calendar_edit_invite_code($1)', [calendar]))
    await assert.rejects(() => db.query('select invite_code from public.calendars where id = $1', [calendar]))
    await db.query(`insert into public.calendar_items
      (id, calendar_id, title, item_type, starts_at, ends_at, created_by, visibility)
      values ($1, $2, 'Solo mio', 'event', now(), now(), $3, 'private')`,
    [personalItem, calendar, viewer])
    assert.equal((await rows('select id from public.calendar_items where created_by = $1', [viewer])).length, 1)
    await as(owner)
    await db.query('select public.manage_calendar_member($1, $2, true, false)', [calendar, editor])
    await as(editor)
    await db.query("update public.calendar_members set style_border = 'dashed' where calendar_id = $1 and user_id = $2", [calendar, viewer])
    await assert.rejects(() => db.query("update public.calendar_members set display_name = 'Falsificato' where calendar_id = $1 and user_id = $2", [calendar, viewer]))
    await as(owner)
    await db.query(`insert into public.calendar_items
      (id, calendar_id, title, item_type, starts_at, ends_at, created_by, visibility, visible_to, tags)
      values ($1, $2, 'Selezionato', 'event', now(), now(), $3, 'selected', array[$4::uuid], array['lavoro'])`,
    [item, calendar, owner, editor])
    await db.query(`insert into public.calendar_items
      (id, calendar_id, title, item_type, starts_at, ends_at, created_by, visibility, tags)
      values ($1, $2, 'Condiviso', 'event', now(), now(), $3, 'everyone', array['famiglia'])`,
    [sharedItem, calendar, owner])
    await as(editor)
    assert.equal((await rows('select title from public.calendar_items where id = $1', [item]))[0].title, 'Selezionato')
    assert.equal((await rows('update public.calendar_items set title = $1 where id = $2 returning id', ['Modifica negata', item])).length, 0)
    await as(owner)
    await db.query('update public.calendar_items set editable_by = array[$1::uuid] where id = $2', [editor, item])
    await as(editor)
    await db.query('update public.calendar_items set title = $1 where id = $2', ['Modificabile', item])
    await assert.rejects(() => db.query('update public.calendar_items set editable_by = array[$1::uuid] where id = $2', [viewer, item]))
    await as(owner)
    await db.query('insert into storage.objects (bucket_id, name) values ($1, $2), ($1, $3)', ['family-shared', file, nextAudioFile])
    await db.query('insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3::jsonb)', ['family-shared', videoFile, JSON.stringify({ mimetype: 'video/mp4' })])
    await db.query('insert into public.watch_sessions (id, calendar_id, name, created_by) values ($1, $2, $3, $4)', [session, calendar, 'Serata', owner])
    await assert.rejects(() => db.query("insert into public.watch_sessions (calendar_id, name, created_by, status) values ($1, 'Bypass', $2, 'finished')", [calendar, owner]))
    await db.query('insert into public.watch_items (id, session_id, calendar_id, title, category, created_by) values ($1, $2, $3, $4, $5, $6)', [choice, session, calendar, 'Titolo', 'film', owner])
    const editCode = (await rows('select public.get_calendar_edit_invite_code($1) as code', [calendar]))[0].code

    await as(viewer)
    assert.deepEqual((await rows('select id from public.calendar_items order by id')).map((row) => row.id), [sharedItem, personalItem])
    assert.equal((await rows('select name from storage.objects')).length, 3)
    assert.equal((await rows('select user_id from public.calendar_view_preferences')).length, 0)
    await db.query(`insert into public.calendar_view_preferences (calendar_id, user_id, hidden_item_ids)
      values ($1, $2, array[$3::uuid])`, [calendar, viewer, sharedItem])
    assert.equal((await rows('select * from public.calendar_view_preferences where user_id = $1', [viewer])).length, 1)
    await as(editor)
    assert.equal((await rows('select * from public.calendar_view_preferences where user_id = $1', [viewer])).length, 0)
    await assert.rejects(() => db.query('insert into public.calendar_view_preferences (calendar_id, user_id) values ($1, $2)', [calendar, viewer]))
    await as(viewer)
    await db.query('select public.join_calendar_with_code($1)', [editCode])
    assert.equal((await rows('select can_edit from public.calendar_members where user_id = $1', [viewer]))[0].can_edit, false)
    await assert.rejects(() => db.query('insert into public.watch_items (session_id, calendar_id, title, category, created_by) values ($1, $2, $3, $4, $5)', [session, calendar, 'No', 'film', viewer]))
    const queue = (await rows('select id from public.shared_audio_playlists where calendar_id = $1 and is_queue', [calendar]))[0]
    assert.ok(queue)
    await db.query('select public.add_shared_audio_playlist_item($1, $2, $3)', [calendar, queue.id, file])
    await db.query('select public.add_shared_audio_playlist_item($1, $2, $3)', [calendar, queue.id, nextAudioFile])
    await assert.rejects(() => db.query('select public.add_shared_audio_playlist_item($1, $2, $3)', [calendar, queue.id, videoFile]))
    await db.query('insert into public.shared_audio_playlists (id, calendar_id, name, created_by) values ($1, $2, $3, $4)', [playlist, calendar, 'Preferiti di famiglia', viewer])
    await db.query('select public.add_shared_audio_playlist_item($1, $2, $3)', [calendar, playlist, file])
    await db.query('insert into public.shared_audio_favorites (calendar_id, user_id, object_path) values ($1, $2, $3)', [calendar, viewer, file])
    await db.query('update public.shared_audio_player_settings set shuffle = true, repeat_mode = $1 where calendar_id = $2', ['one', calendar])
    await db.query('select public.set_shared_playback($1, $2, 0, true)', [calendar, file])
    await db.query('select public.advance_shared_playback($1, $2, 1)', [calendar, file])
    assert.equal((await rows('select object_path, position_seconds, playing from public.get_shared_playback($1)', [calendar]))[0].object_path, file)
    assert.equal((await rows('select user_id from public.shared_audio_favorites where calendar_id = $1', [calendar])).length, 1)
    await db.query("update public.calendar_members set allow_style_editors = false where calendar_id = $1 and user_id = $2", [calendar, viewer])
    await as(editor)
    assert.equal((await rows("update public.calendar_members set style_border = 'dashed' where calendar_id = $1 and user_id = $2 returning user_id", [calendar, viewer])).length, 0)
    await as(viewer)
    await assert.rejects(() => db.query('insert into storage.objects (bucket_id, name) values ($1, $2)', ['family-shared', `${calendar}/vietato`]))
    await db.query('select public.set_shared_playback($1, $2, 0, true)', [calendar, nextAudioFile])
    assert.equal((await rows('select user_id from public.shared_audio_favorites where calendar_id = $1', [calendar])).length, 1)
    await as(owner)
    assert.equal((await rows('select user_id from public.shared_audio_favorites where calendar_id = $1', [calendar])).length, 0)
    await as(viewer)
    await db.query('insert into public.watch_participants (session_id, calendar_id, user_id) values ($1, $2, $3)', [session, calendar, viewer])
    await assert.rejects(() => db.query('insert into public.watch_votes (session_id, item_id, user_id, liked, rating) values ($1, $2, $3, true, 4)', [session, choice, viewer]))
    await as(editor)
    await assert.rejects(() => db.query('select public.start_watch_round($1)', [session]))
    await db.query('insert into public.watch_participants (session_id, calendar_id, user_id) values ($1, $2, $3)', [session, calendar, editor])
    await db.query('select public.start_watch_round($1)', [session])
    // Titoli e partecipanti restano gestibili anche durante la votazione.
    const lateItem = (await rows('insert into public.watch_items (session_id, calendar_id, title, category, created_by) values ($1, $2, $3, $4, $5) returning id', [session, calendar, 'Aggiunto dopo', 'film', editor]))[0].id
    assert.equal((await rows('select status from public.watch_sessions where id = $1', [session]))[0].status, 'voting')
    assert.equal((await rows('delete from public.watch_items where id = $1 returning id', [lateItem])).length, 1)
    assert.equal((await rows('delete from public.watch_participants where session_id = $1 and user_id = $2 returning user_id', [session, viewer])).length, 1)
    await db.query('insert into public.watch_participants (session_id, calendar_id, user_id) values ($1, $2, $3)', [session, calendar, viewer])
    await db.query("select public.set_watch_session_status($1, 'draft')", [session])
    assert.equal((await rows('select status from public.watch_sessions where id = $1', [session]))[0].status, 'draft')
    await assert.rejects(() => db.query("select public.set_watch_session_status($1, 'finished')", [session]))
    await assert.rejects(() => db.query("select public.set_watch_session_status($1, 'chiusa')", [session]))
    await db.query("select public.set_watch_session_status($1, 'voting')", [session])
    assert.equal((await rows('update public.watch_sessions set name = $1 where id = $2 returning id', ['Serata film', session])).length, 1)
    await as(viewer)
    await assert.rejects(() => db.query("select public.set_watch_session_status($1, 'draft')", [session]))
    assert.equal((await rows('update public.watch_sessions set name = $1 where id = $2 returning id', ['Rinomina negata', session])).length, 0)
    assert.equal((await rows('delete from public.watch_participants where session_id = $1 and user_id = $2 returning user_id', [session, editor])).length, 0)
    await assert.rejects(() => db.query('insert into public.watch_participants (session_id, calendar_id, user_id) values ($1, $2, $3)', [session, calendar, owner]))
    await db.query('insert into public.watch_votes (session_id, item_id, user_id, liked, rating) values ($1, $2, $3, true, 4)', [session, choice, viewer])
    await assert.rejects(() => db.query('update public.watch_votes set rating = 6 where user_id = $1', [viewer]))
    const progress = Object.fromEntries((await rows('select user_id, voted from public.get_watch_vote_progress($1)', [session])).map((row) => [row.user_id, row.voted]))
    assert.deepEqual(progress, { [viewer]: 1, [editor]: 0 })

    await as(editor)
    assert.equal((await rows('select * from public.watch_votes')).length, 0)
    assert.equal((await rows('select public.finish_watch_round_if_complete($1) as complete', [session]))[0].complete, false)
    await db.query('insert into public.watch_votes (session_id, item_id, user_id, liked, rating) values ($1, $2, $3, true, 5)', [session, choice, editor])
    assert.equal((await rows('select public.finish_watch_round_if_complete($1) as complete', [session]))[0].complete, true)
    assert.equal((await rows('select * from public.watch_votes')).length, 2)
    await assert.rejects(() => db.query('update public.watch_votes set rating = 3 where user_id = $1', [editor]))
    // Un nuovo titolo in una sessione conclusa riapre la votazione.
    const reopenItem = (await rows('insert into public.watch_items (session_id, calendar_id, title, category, created_by) values ($1, $2, $3, $4, $5) returning id', [session, calendar, 'Ripensamento', 'serie', editor]))[0].id
    assert.equal((await rows('select status from public.watch_sessions where id = $1', [session]))[0].status, 'voting')
    assert.equal((await rows('select public.finish_watch_round_if_complete($1) as complete', [session]))[0].complete, false)
    await db.query('delete from public.watch_items where id = $1', [reopenItem])
    assert.equal((await rows('select public.finish_watch_round_if_complete($1) as complete', [session]))[0].complete, true)
    await db.exec('reset role')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [owner])
    await db.exec('drop index public.shared_audio_one_queue_per_calendar_idx')
    await db.query('insert into public.shared_audio_playlists (id, calendar_id, name, is_queue, created_by) values ($1, $2, $3, true, $4)', [legacyQueue, calendar, 'Coda condivisa', owner])
    await db.query('insert into storage.objects (bucket_id, name) values ($1, $2)', ['family-shared', legacyAudioFile])
    await db.query('insert into public.shared_audio_playlist_items (playlist_id, calendar_id, object_path, position, added_by) values ($1, $2, $3, 0, $4)', [legacyQueue, calendar, legacyAudioFile, owner])
    await db.query('update public.shared_audio_player_settings set active_playlist_id = $1 where calendar_id = $2', [legacyQueue, calendar])
    await db.exec(schema)
    assert.deepEqual((await rows('select id from public.shared_audio_playlists where calendar_id = $1 and is_queue', [calendar])).map((row) => row.id), [legacyQueue])
    assert.equal((await rows('select object_path from public.shared_audio_playlist_items where playlist_id = $1', [legacyQueue])).length, 3)
    assert.equal((await rows('select active_playlist_id from public.shared_audio_player_settings where calendar_id = $1', [calendar]))[0].active_playlist_id, legacyQueue)
    await db.query('insert into public.calendars (id, name, created_by) values ($1, $2, $3)', [otherCalendar, 'Secondo spazio', owner])
    const otherQueue = (await rows('select id from public.shared_audio_playlists where calendar_id = $1 and is_queue', [otherCalendar]))[0].id
    await db.exec('drop index public.shared_audio_one_queue_per_calendar_idx')
    await db.query('insert into public.shared_audio_playlists (id, calendar_id, name, is_queue, created_by) values ($1, $2, $3, true, $4)', [secondLegacyQueue, calendar, 'Coda condivisa', owner])
    await db.query('update public.shared_audio_player_settings set active_playlist_id = $1 where calendar_id = $2', [playlist, calendar])
    await db.exec('alter table public.shared_audio_player_settings disable trigger check_shared_audio_player_settings')
    await db.query('update public.shared_audio_player_settings set active_playlist_id = $1 where calendar_id = $2', [legacyQueue, otherCalendar])
    await db.exec('alter table public.shared_audio_player_settings enable trigger check_shared_audio_player_settings')
    await db.exec(schema)
    assert.equal((await rows('select active_playlist_id from public.shared_audio_player_settings where calendar_id = $1', [calendar]))[0].active_playlist_id, playlist)
    assert.equal((await rows('select active_playlist_id from public.shared_audio_player_settings where calendar_id = $1', [otherCalendar]))[0].active_playlist_id, otherQueue)
    await as(editor)
    assert.equal((await rows('select status from public.watch_sessions where id = $1', [session]))[0].status, 'finished')
    assert.equal((await rows('select * from public.watch_votes')).length, 2)
    assert.equal((await rows('select id from public.calendar_items')).length, 2)
    const oldVersion = (await rows('select sync_updated_at from public.calendar_items where id = $1', [item]))[0].sync_updated_at
    assert.equal((await rows('update public.calendar_items set title = $1 where id = $2 returning id', ['Aggiornato', item])).length, 1)
    const newVersion = (await rows('select sync_updated_at from public.calendar_items where id = $1', [item]))[0].sync_updated_at
    assert.ok(newVersion > oldVersion)
    await assert.rejects(() => db.query('update public.calendar_items set created_by = $1 where id = $2', [editor, item]))
    await db.query('select public.set_shared_playback($1, $2, 12, true)', [calendar, file])
    assert.equal((await rows('select * from public.get_shared_playback($1)', [calendar]))[0].playing, true)
    await assert.rejects(() => db.query('select public.set_shared_playback($1, $2, -1, true)', [calendar, file]))
    assert.equal((await rows('update public.watch_votes set liked = false where user_id = $1 returning item_id', [viewer])).length, 0)

    await as(outsider)
    await db.query("select set_config('request.jwt.claim.topic', $1, false)", [`shared-stream:${calendar}`])
    await assert.rejects(() => db.query("insert into realtime.messages (extension) values ('broadcast')"))
    assert.equal((await rows('select id from public.watch_sessions')).length, 0)
    assert.equal((await rows('select extension from realtime.messages')).length, 0)
    assert.equal((await rows('select name from storage.objects')).length, 0)
    await assert.rejects(() => db.query('select public.get_shared_playback($1)', [calendar]))
    await assert.rejects(() => db.query('insert into public.watch_participants (session_id, calendar_id, user_id) values ($1, $2, $3)', [session, calendar, outsider]))

    await as(owner)
    await db.query('select public.manage_calendar_member($1, $2, false, true)', [calendar, viewer])
    const newCode = (await rows('select public.get_calendar_invite_code($1) as code', [calendar]))[0].code
    const newEditCode = (await rows('select public.get_calendar_edit_invite_code($1) as code', [calendar]))[0].code
    assert.notEqual(newCode, code)
    assert.notEqual(newEditCode, editCode)
    assert.equal((await rows('select user_id from public.watch_participants where user_id = $1', [viewer])).length, 0)
    assert.equal((await rows('select user_id from public.watch_votes where user_id = $1', [viewer])).length, 0)
    await as(viewer)
    assert.equal((await rows('select name from storage.objects')).length, 0)
    await assert.rejects(() => db.query('select public.join_calendar_with_code($1)', [code]))
    await assert.rejects(() => db.query('select public.join_calendar_with_code($1)', [editCode]))
    await db.query('select public.join_calendar_with_code($1)', [newEditCode])
    assert.equal((await rows('select can_edit from public.calendar_members where user_id = $1', [viewer]))[0].can_edit, true)
    await as(owner)
    assert.equal((await rows('delete from public.watch_sessions where id = $1 returning id', [session])).length, 1)
    assert.equal((await rows("select row_key from public.sync_tombstones where table_name = 'watch_sessions' and row_key = jsonb_build_object('id', $1::text)", [session])).length, 1)

    await db.query(
      `insert into public.calendar_schedule_sources (calendar_id, user_id, provider, feed_url)
       values ($1, $2, 'polito', 'https://my.polito.it/orari.ics')`,
      [calendar, owner],
    )
    assert.equal((await rows('select id from public.calendar_schedule_sources')).length, 1)
    const from = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const until = new Date(Date.now() + 400 * 24 * 60 * 60 * 1000).toISOString()
    const event = {
      uid: 'a'.repeat(64),
      title: 'Analisi matematica',
      description: 'Aula 1',
      starts_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      ends_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      all_day: false,
    }
    await as(outsider)
    assert.equal((await rows('select id from public.calendar_schedule_sources')).length, 0)
    await assert.rejects(() => db.query(
      `insert into public.calendar_schedule_sources (calendar_id, user_id, provider, feed_url)
       values ($1, $2, 'unito', 'https://unito.prod.up.cineca.it/orari.ics')`,
      [calendar, outsider],
    ))
    await assert.rejects(() => db.query('select public.sync_calendar_schedule($1, $2, $3, $4, $5::jsonb)', [
      calendar, 'polito', from, until, JSON.stringify([event]),
    ]))
    await as(owner)
    await db.query('select public.sync_calendar_schedule($1, $2, $3, $4, $5::jsonb)', [
      calendar, 'polito', from, until, JSON.stringify([event]),
    ])
    let imported = (await rows(
      'select id, visibility, visible_to, assignee_id, item_type, source_provider, source_uid from public.calendar_items where source_uid = $1',
      [event.uid],
    ))[0]
    assert.equal(imported.visibility, 'everyone')
    assert.equal(imported.assignee_id, owner)
    assert.equal(imported.item_type, 'lesson')
    assert.equal(imported.source_provider, 'polito')

    await db.query(
      'update public.calendar_items set visibility = $1, visible_to = array[$2::uuid], assignee_id = $3 where id = $4',
      ['selected', editor, editor, imported.id],
    )
    await db.query('select public.sync_calendar_schedule($1, $2, $3, $4, $5::jsonb)', [
      calendar, 'polito', from, until, JSON.stringify([{ ...event, title: 'Analisi aggiornata' }]),
    ])
    imported = (await rows(
      'select title, visibility, visible_to, assignee_id from public.calendar_items where id = $1',
      [imported.id],
    ))[0]
    assert.equal(imported.title, 'Analisi aggiornata')
    assert.equal(imported.visibility, 'selected')
    assert.deepEqual(imported.visible_to, [editor])
    assert.equal(imported.assignee_id, editor)

    await as(editor)
    assert.equal((await rows('select id from public.calendar_schedule_sources')).length, 0)
    await as(owner)
    await db.query('select public.sync_calendar_schedule($1, $2, $3, $4, $5::jsonb)', [
      calendar, 'polito', from, until, '[]',
    ])
    assert.equal((await rows('select id from public.calendar_items where source_uid = $1', [event.uid])).length, 0)
  } finally {
    await db.close()
  }
})

test('profili Mii leggibili solo ai membri dei calendari condivisi e modificabili solo dal proprietario', async () => {
  const db = new PGlite({ extensions: { pgcrypto } })
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create table auth.users (id uuid primary key, email text);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to authenticated;
      grant execute on function auth.uid() to authenticated;
      create schema storage;
      create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
      create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, metadata jsonb);
      alter table storage.objects enable row level security;
      grant usage on schema storage to authenticated;
      grant select, insert, delete on storage.objects to authenticated;
      create schema realtime;
      create table realtime.messages (extension text);
      alter table realtime.messages enable row level security;
      grant usage on schema realtime to authenticated;
      grant select, insert on realtime.messages to authenticated;
      create function realtime.topic() returns text language sql stable as $$
        select current_setting('request.jwt.claim.topic', true)
      $$;
      grant execute on function realtime.topic() to authenticated;
      create publication supabase_realtime;
    `)
    await db.exec(await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8'))
    for (const [id, email] of [[owner, 'owner@example.test'], [viewer, 'viewer@example.test'], [outsider, 'other@example.test']]) {
      await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email])
    }

    async function as(id) {
      await db.exec('reset role')
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id])
      await db.exec('set role authenticated')
    }
    async function rows(sql, params = []) {
      return (await db.query(sql, params)).rows
    }

    await as(owner)
    await db.query('insert into public.calendars (id, name, created_by) values ($1, $2, $3)', [calendar, 'Famiglia', owner])
    const code = (await rows('select public.get_calendar_invite_code($1) as code', [calendar]))[0].code
    await as(viewer)
    await db.query('select public.join_calendar_with_code($1)', [code])

    await as(owner)
    await db.query(
      `insert into public.user_profiles (user_id, bio, avatar) values ($1, 'Ciao', '{"faceShape": 2}'::jsonb)`,
      [owner],
    )
    assert.deepEqual((await rows('select interface_theme from public.user_profiles where user_id = $1', [owner]))[0].interface_theme, {
      mode: 'light',
      accent: 'violet',
      density: 'comfortable',
    })
    await assert.rejects(() => db.query(
      `insert into public.user_profiles (user_id, bio) values ($1, 'falso')`,
      [viewer],
    ))

    await as(viewer)
    await assert.rejects(() => db.query(
      `insert into public.user_profiles (user_id, avatar) values ($1, '[1,2]'::jsonb)`,
      [viewer],
    ))

    assert.equal((await rows('select bio from public.user_profiles where user_id = $1', [owner]))[0].bio, 'Ciao')
    await db.query(
      'insert into public.user_profiles (user_id, bio, interface_theme) values ($1, $2, $3::jsonb)',
      [viewer, 'Mamma', JSON.stringify({ mode: 'dark', accent: 'blue', density: 'compact' })],
    )
    await db.query(`update public.user_profiles set bio = 'Mamma felice' where user_id = $1`, [viewer])
    assert.equal((await rows(`update public.user_profiles set bio = 'hack' where user_id = $1 returning user_id`, [owner])).length, 0)
    assert.equal((await rows(
      `update public.user_profiles set interface_theme = '{"mode":"dark"}'::jsonb where user_id = $1 returning user_id`,
      [owner],
    )).length, 0)
    assert.equal((await rows('select bio from public.user_profiles where user_id = $1', [owner]))[0].bio, 'Ciao')
    assert.deepEqual((await rows('select interface_theme from public.user_profiles where user_id = $1', [viewer]))[0].interface_theme, {
      mode: 'dark',
      accent: 'blue',
      density: 'compact',
    })

    await as(outsider)
    assert.equal((await rows('select user_id from public.user_profiles')).length, 0)
    await as(owner)
    assert.equal((await rows('select user_id from public.user_profiles where user_id = $1', [viewer])).length, 1)
  } finally {
    await db.close()
  }
})

