import uuid
import django.db.models.deletion
from django.db import migrations, models
import support.models


class Migration(migrations.Migration):

    dependencies = [
        ('support', '0007_organization_ai_actions_and_proposedaction'),
    ]

    operations = [
        migrations.AddField(
            model_name='ticket',
            name='external_thread_id',
            field=models.CharField(blank=True, db_index=True, default='', max_length=255),
        ),
        migrations.AddField(
            model_name='ticket',
            name='reference_code',
            field=models.CharField(blank=True, db_index=True, default='', max_length=20),
        ),
        migrations.AddField(
            model_name='message',
            name='channel',
            field=models.CharField(choices=[
                ('api', 'API / Manual'),
                ('portal', 'Web Portal'),
                ('email', 'Email'),
                ('widget', 'Live Chat Widget'),
                ('whatsapp', 'WhatsApp'),
            ], default='api', max_length=20),
        ),
        migrations.AddField(
            model_name='message',
            name='delivery_status',
            field=models.CharField(choices=[
                ('pending', 'Pending'),
                ('sent', 'Sent'),
                ('delivered', 'Delivered'),
                ('failed', 'Failed'),
            ], default='sent', max_length=16),
        ),
        migrations.AddField(
            model_name='message',
            name='direction',
            field=models.CharField(choices=[
                ('inbound', 'Inbound'),
                ('outbound', 'Outbound'),
                ('internal', 'Internal'),
            ], default='outbound', max_length=12),
        ),
        migrations.AddField(
            model_name='message',
            name='external_message_id',
            field=models.CharField(blank=True, db_index=True, default='', max_length=255),
        ),
        migrations.CreateModel(
            name='MessageAttachment',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('file', models.FileField(upload_to='ticket_attachments/')),
                ('filename', models.CharField(max_length=240)),
                ('content_type', models.CharField(blank=True, default='', max_length=120)),
                ('file_size', models.PositiveIntegerField(default=0)),
                ('uploaded_at', models.DateTimeField(auto_now_add=True)),
                ('message', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='attachments', to='support.message')),
            ],
            options={
                'ordering': ['uploaded_at'],
            },
        ),
        migrations.CreateModel(
            name='ActionConnector',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('name', models.CharField(max_length=120)),
                ('connector_type', models.CharField(choices=[
                    ('slack', 'Slack Webhook'),
                    ('stripe', 'Stripe Action Webhook'),
                    ('generic_webhook', 'Generic Signed Webhook'),
                ], default='generic_webhook', max_length=24)),
                ('endpoint_url', models.URLField(max_length=500)),
                ('signing_secret', models.CharField(default=support.models._default_webhook_secret, max_length=128)),
                ('event_types', models.JSONField(blank=True, default=list)),
                ('is_active', models.BooleanField(default=True)),
                ('last_status_code', models.IntegerField(blank=True, null=True)),
                ('last_triggered_at', models.DateTimeField(blank=True, null=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('organization', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='action_connectors', to='support.organization')),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
        migrations.CreateModel(
            name='ActionDelivery',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('idempotency_key', models.UUIDField(default=uuid.uuid4, editable=False, unique=True)),
                ('request_payload', models.JSONField(blank=True, default=dict)),
                ('response_status', models.IntegerField(blank=True, null=True)),
                ('response_body', models.TextField(blank=True, default='')),
                ('success', models.BooleanField(default=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('connector', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='deliveries', to='support.actionconnector')),
                ('proposed_action', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='deliveries', to='support.proposedaction')),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
    ]