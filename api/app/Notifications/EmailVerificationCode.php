<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class EmailVerificationCode extends Notification
{
    public function __construct(
        public readonly string $code,
        public readonly int $ttlMinutes,
    ) {}

    /**
     * @return array<int, string>
     */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject("Your DateMate code: {$this->code}")
            ->greeting('Welcome to DateMate!')
            ->line('Enter this code in the app to verify your email:')
            ->line("**{$this->code}**")
            ->line("It expires in {$this->ttlMinutes} minutes. If you didn't sign up, you can ignore this email.");
    }
}
