<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Vorhandene E-Mail-Adressen klein schreiben, damit die Anmeldung unabhängig von der Schreibweise klappt.
 * Gibt es dieselbe Adresse in zwei Schreibweisen, bleibt der zweite Eintrag unverändert (kein Datenverlust).
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (DB::table('users')->select('id', 'email')->orderBy('id')->get() as $user) {
            $normalized = mb_strtolower(trim((string) $user->email));
            if ($normalized === $user->email) {
                continue;
            }
            $taken = DB::table('users')->where('email', $normalized)->where('id', '!=', $user->id)->exists();
            if (! $taken) {
                DB::table('users')->where('id', $user->id)->update(['email' => $normalized]);
            }
        }
    }

    public function down(): void
    {
        // nichts zurückzunehmen
    }
};
