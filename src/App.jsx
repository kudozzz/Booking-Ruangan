import React, { useState, useMemo, useCallback, useEffect } from 'react';

// shadcn/ui components
import { Card, CardHeader, CardContent, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { Alert, AlertDescription } from '@/components/ui/alert';

// Icons
import { Calendar, Clock, MapPin, Trash2, CheckCircle, DoorOpen, Loader2, Wifi, WifiOff } from 'lucide-react';

// Supabase
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

/* ============================================================
   CONSTANTS
   ============================================================ */
const ROOMS = [
  { id: 1, name: 'Private Room Lt.2', floor: 'Lantai 2', color: '#6366f1' },
  { id: 2, name: 'Private Room Lt.3', floor: 'Lantai 3', color: '#f59e0b' },
];

const TIME_SLOTS = [
  { id: 'A', label: '06:00 - 09:00' },
  { id: 'B', label: '09:00 - 12:00' },
  { id: 'C', label: '12:00 - 15:00' },
  { id: 'D', label: '15:00 - 18:00' },
];

function getDateRange() {
  const dates = [];
  const now = new Date();
  for (let i = 0; i <= 3; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() + i);
    dates.push(d.toISOString().split('T')[0]);
  }
  return dates;
}

function formatDate(str) {
  const d = new Date(str + 'T00:00:00');
  return d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

const today = new Date().toISOString().split('T')[0];

/* ============================================================
   MAIN APP
   ============================================================ */
export default function App() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [connected, setConnected] = useState(true);
  const [form, setForm] = useState({ name: '', room: '', date: '', slotId: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const availableDates = useMemo(() => getDateRange(), []);

  /* ---------- FETCH BOOKINGS ---------- */
  const fetchBookings = useCallback(async () => {
    const { data, error } = await supabase
      .from('bookings')
      .select('*')
      .gte('date', today)
      .order('date')
      .order('slot_id');
    if (error) { console.error(error); setConnected(false); }
    else { setBookings(data || []); setConnected(true); }
    setLoading(false);
  }, []);

  /* ---------- REALTIME SUBSCRIPTION ---------- */
  useEffect(() => {
    fetchBookings();
    const channel = supabase
      .channel('bookings-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => {
        fetchBookings();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchBookings]);

  /* ---------- HELPERS ---------- */
  const isSlotTaken = useCallback((roomId, date, slotId) => {
    return bookings.some(b => b.room_id === roomId && b.date === date && b.slot_id === slotId);
  }, [bookings]);

  const countUserSlotsOnDate = useCallback((name, date) => {
    return bookings.filter(b => b.name.toLowerCase() === name.toLowerCase() && b.date === date).length;
  }, [bookings]);

  /* ---------- BOOK ---------- */
  const handleBook = async () => {
    setError(''); setSuccess('');
    if (!form.name.trim() || !form.room || !form.date || !form.slotId) {
      setError('Semua field harus diisi.'); return;
    }
    const roomId = Number(form.room);
    if (isSlotTaken(roomId, form.date, form.slotId)) {
      setError('Slot ini sudah dibooking. Silakan pilih slot lain.'); return;
    }
    if (countUserSlotsOnDate(form.name, form.date) >= 2) {
      setError(`Maksimal 2 slot per hari. "${form.name}" sudah memiliki 2 booking pada tanggal ini.`); return;
    }

    const room = ROOMS.find(r => r.id === roomId);
    const slot = TIME_SLOTS.find(s => s.id === form.slotId);

    setSubmitting(true);
    const { error: insertErr } = await supabase.from('bookings').insert({
      name: form.name.trim(),
      room_id: roomId,
      room_name: room.name,
      date: form.date,
      slot_id: form.slotId,
      slot_label: slot.label,
    });
    setSubmitting(false);

    if (insertErr) {
      if (insertErr.code === '23505') setError('Slot ini sudah dibooking oleh orang lain.');
      else setError('Gagal menyimpan booking. Coba lagi.');
      return;
    }

    setSuccess(`Berhasil booking ${room.name} pada ${formatDate(form.date)}, ${slot.label}`);
    setForm(f => ({ ...f, room: '', date: '', slotId: '' }));
    fetchBookings();
  };

  /* ---------- DELETE ---------- */
const removeBooking = useCallback(async (id) => {
    const password = window.prompt('Masukkan password untuk menghapus booking:');
    if (password !== 'cancel') {
        alert('Password salah. Penghapusan dibatalkan.');
        return;
    }
    await supabase.from('bookings').delete().eq('id', id);
    fetchBookings();
}, [fetchBookings]);

  const sorted = useMemo(() => [...bookings].sort((a, b) => a.date.localeCompare(b.date) || a.slot_id.localeCompare(b.slot_id)), [bookings]);

  /* ---------- LOADING ---------- */
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
        <div className="text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-primary" />
          <p className="text-muted-foreground text-sm">Memuat data booking...</p>
        </div>
      </div>
    );
  }

  /* ---------- RENDER ---------- */
  return (
    <div className="min-h-screen bg-background text-foreground p-4 md:p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <DoorOpen className="w-8 h-8 text-primary" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Booking Ruangan</h1>
            <p className="text-muted-foreground text-sm">Reservasi Private Room dengan mudah</p>
          </div>
        </div>
        <Badge variant={connected ? 'secondary' : 'destructive'} className="flex items-center gap-1.5">
          {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
          {connected ? 'Live' : 'Offline'}
        </Badge>
      </div>

      <Tabs defaultValue="book" className="space-y-6">
        <TabsList>
          <TabsTrigger value="book">Booking</TabsTrigger>
          <TabsTrigger value="schedule">Jadwal</TabsTrigger>
          <TabsTrigger value="list">Daftar Booking ({bookings.length})</TabsTrigger>
        </TabsList>

        {/* === BOOKING TAB === */}
        <TabsContent value="book">
          <div className="grid md:grid-cols-2 gap-6">
            <Card className="border-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Calendar className="w-5 h-5" /> Booking Baru</CardTitle>
                <CardDescription>Maks. 2 slot per orang per hari · Booking hingga 3 hari ke depan</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
                {success && <Alert><AlertDescription className="text-green-600 dark:text-green-400">{success}</AlertDescription></Alert>}

                <div className="space-y-1">
                  <label className="text-sm font-medium text-muted-foreground">Nama</label>
                  <Input placeholder="Masukkan nama Anda" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium text-muted-foreground">Ruangan</label>
                  <Select value={form.room} onValueChange={v => setForm(f => ({ ...f, room: v }))}>
                    <SelectTrigger><SelectValue placeholder="Pilih ruangan" /></SelectTrigger>
                    <SelectContent>
                      {ROOMS.map(r => <SelectItem key={r.id} value={String(r.id)}>{r.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium text-muted-foreground">Tanggal</label>
                  <Select value={form.date} onValueChange={v => setForm(f => ({ ...f, date: v }))}>
                    <SelectTrigger><SelectValue placeholder="Pilih tanggal" /></SelectTrigger>
                    <SelectContent>
                      {availableDates.map(d => (
                        <SelectItem key={d} value={d}>{formatDate(d)}{d === today ? ' (Hari ini)' : ''}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium text-muted-foreground">Slot Waktu</label>
                  <div className="grid grid-cols-2 gap-2">
                    {TIME_SLOTS.map(slot => {
                      const taken = form.room && form.date ? isSlotTaken(Number(form.room), form.date, slot.id) : false;
                      const selected = form.slotId === slot.id;
                      return (
                        <button
                          key={slot.id}
                          disabled={taken}
                          onClick={() => setForm(f => ({ ...f, slotId: slot.id }))}
                          className={`p-3 rounded-lg border text-sm font-medium transition-all ${
                            taken
                              ? 'bg-muted text-muted-foreground line-through cursor-not-allowed opacity-50'
                              : selected
                              ? 'border-primary bg-primary/10 text-primary ring-2 ring-primary'
                              : 'hover:border-primary/50 hover:bg-muted/50 cursor-pointer'
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5 inline mr-1.5" />
                          {slot.label}
                          {taken && <span className="block text-xs mt-1">Terisi</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
              <CardFooter>
                <Button className="w-full" onClick={handleBook} disabled={submitting}>
                  {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle className="w-4 h-4 mr-2" />}
                  {submitting ? 'Menyimpan...' : 'Booking Sekarang'}
                </Button>
              </CardFooter>
            </Card>

            {/* Room info cards */}
            <div className="space-y-4">
              {ROOMS.map(room => {
                const todayBookings = bookings.filter(b => b.room_id === room.id && b.date === today);
                const available = 4 - todayBookings.length;
                return (
                  <Card key={room.id} className="hover:shadow-md transition-shadow">
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base flex items-center gap-2">
                          <div className="w-3 h-3 rounded-full" style={{ background: room.color }} />
                          {room.name}
                        </CardTitle>
                        <Badge variant={available > 0 ? 'secondary' : 'destructive'}>
                          {available > 0 ? `${available} slot tersedia` : 'Penuh hari ini'}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-muted-foreground flex items-center gap-2"><MapPin className="w-4 h-4" />{room.floor}</p>
                      {todayBookings.length > 0 && (
                        <div className="mt-3 space-y-1.5">
                          {todayBookings.sort((a,b) => a.slot_id.localeCompare(b.slot_id)).map(b => (
                            <div key={b.id} className="flex items-center justify-between text-xs bg-muted/50 rounded px-2 py-1.5">
                              <span className="font-medium">{b.slot_label}</span>
                              <span className="text-muted-foreground">{b.name}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </TabsContent>

        {/* === SCHEDULE TAB === */}
        <TabsContent value="schedule">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Jadwal 4 Hari ke Depan</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {ROOMS.map(room => (
                <div key={room.id} className="mb-6">
                  <h3 className="font-semibold text-sm mb-2 flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full" style={{ background: room.color }} />
                    {room.name}
                  </h3>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-32">Tanggal</TableHead>
                        {TIME_SLOTS.map(s => <TableHead key={s.id} className="text-center text-xs">{s.label}</TableHead>)}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {availableDates.map(date => (
                        <TableRow key={date}>
                          <TableCell className="text-xs font-medium">{formatDate(date)}</TableCell>
                          {TIME_SLOTS.map(slot => {
                            const booking = bookings.find(b => b.room_id === room.id && b.date === date && b.slot_id === slot.id);
                            return (
                              <TableCell key={slot.id} className="text-center">
                                {booking ? (
                                  <Badge variant="secondary" className="text-xs">{booking.name}</Badge>
                                ) : (
                                  <span className="text-xs text-green-600 dark:text-green-400">Tersedia</span>
                                )}
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* === LIST TAB === */}
        <TabsContent value="list">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Daftar Semua Booking</CardTitle>
            </CardHeader>
            <CardContent>
              {sorted.length === 0 ? (
                <p className="text-muted-foreground text-sm py-8 text-center">Belum ada booking.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nama</TableHead>
                      <TableHead>Ruangan</TableHead>
                      <TableHead>Tanggal</TableHead>
                      <TableHead>Waktu</TableHead>
                      <TableHead className="text-right">Hapus</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sorted.map(b => (
                      <TableRow key={b.id}>
                        <TableCell className="font-medium">{b.name}</TableCell>
                        <TableCell>{b.room_name}</TableCell>
                        <TableCell>{formatDate(b.date)}</TableCell>
                        <TableCell>{b.slot_label}</TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" onClick={() => removeBooking(b.id)}>
                            <Trash2 className="w-4 h-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}