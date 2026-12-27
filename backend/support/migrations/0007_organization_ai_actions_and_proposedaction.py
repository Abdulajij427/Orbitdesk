import uuid
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('support', '0006_organization_auto_resolve_enabled_and_more'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name='organization',
            name='ai_action_max_auto_amount',
            field=models.FloatField(default=50.0),
        ),
        migrations.AddField(
            model_name='organization',
            name='ai_action_require_approval',
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name='organization',
            name='ai_actions_enabled',
            field=models.BooleanField(default=True),
        ),
        migrations.CreateModel(
            name='ProposedAction',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('action_type', models.CharField(choices=[
                    ('refund', 'Issue Refund'),
                    ('credit', 'Apply Account Credit'),
                    ('account_update', 'Update Account Details'),
                    ('priority_escalation', 'Escalate Priority'),
                    ('ticket_resolve', 'Resolve Ticket'),
                    ('subscription_cancel', 'Cancel Subscription'),
                ], max_length=32)),
                ('title', models.CharField(max_length=200)),
                ('rationale', models.TextField(blank=True, default='')),
                ('payload', models.JSONField(blank=True, default=dict)),
                ('amount', models.FloatField(blank=True, null=True)),
                ('confidence', models.FloatField(default=0.75)),
                ('risk_level', models.CharField(choices=[
                    ('low', 'Low Risk'),
                    ('medium', 'Medium Risk'),
                    ('high', 'High Risk'),
                ], default='medium', max_length=12)),
                ('status', models.CharField(choices=[
                    ('pending', 'Pending Approval'),
                    ('approved', 'Approved & Executed'),
                    ('rejected', 'Rejected'),
                    ('auto_executed', 'Auto-Executed'),
                ], default='pending', max_length=20)),
                ('guardrail_reason', models.TextField(blank=True, default='')),
                ('execution_result', models.JSONField(blank=True, default=dict)),
                ('reviewed_at', models.DateTimeField(blank=True, null=True)),
                ('review_note', models.TextField(blank=True, default='')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('organization', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='proposed_actions', to='support.organization')),
                ('reviewed_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='reviewed_actions', to=settings.AUTH_USER_MODEL)),
                ('ticket', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='proposed_actions', to='support.ticket')),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
    ]